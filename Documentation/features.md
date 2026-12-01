# Features

## All Entries and Dashboards

**All entries** (the second button of the rail, a list icon) shows every entry of the vault in one list — it is what the app opens with and what a new tab shows. A **dashboard** is a list over entries chosen by category and tag: Journal, Practice and Knowledge are dashboards a fresh vault starts with, and you can add your own. Each one has a button in the rail and, in the plus's window, a heading over its categories.

- **Create** a dashboard with the "Dashboard" tile of the rail's plus: it opens at once, together with its settings.
- **Settings** — the button beside "New …" on every dashboard, or "Dashboard settings" in its right-click menu in the rail: the name, the icon (a line symbol in the style of the rail — first choice, a fixed selection of about a hundred with a search by name in the app's language or English — an emoji or an image), which categories it shows ("All" means every category; a new category can be created right there and is ticked at once) and which tags. An entry shows when it passes both rules — its category is ticked and it carries one of the tags; a rule left empty does not narrow. A dashboard whose categories or tags have all been deleted or are in the Trash shows no entries until its settings are changed; the settings then say so in a red note, tick no "All" and offer "Remove filter" for the gone tags, and saving only its name or icon leaves the filter as it was. A new entry made or imported into such a dashboard opens in "All entries", since it would not show there. A rule you clear yourself and save shows everything. A renamed Journal, Practice or Knowledge shows its new name as title, tab title and rail tooltip; cleared, the name goes back to the translated one. "All entries" has a name and an icon, but no filter.
- **Reorder** by dragging a dashboard's rail button, or with Move up / Move down in its right-click menu. The plus's groups follow the same order.
- **Delete** from the right-click menu or the settings: the dashboard goes to the Trash, with an undo toast, and can be restored from there; its entries stay where they are. "All entries" cannot be deleted, so no entry can become unfindable.

A dashboard's list has the usual search, category filter, grouping by category and view (list, cards, wide cards, timeline) and sort in the right sidebar; view, sort, grouping and the info line's form are kept with the dashboard, across a restart and in a backup. "New entry" creates an entry in the dashboard's first category (in "All entries", one without a category) and with the first tag of its tag filter, so it passes the filter and stays in the list. Each entry shows with its icon (its own, else one a block gives it — such as the moon phase —, else its category's emoji, else 📄), its category, the date the dashboard sorts by and what its blocks add, such as a sigil's target date — short (icon and date) or detailed ("Target date: Dec 12, 2026"), as chosen in the dashboard's settings; a card puts it on a line of its own, and none of it is cut off (a card also shows the entry's tags in one line: those that fit whole, the rest as "+N" with the hidden names in its tooltip; if not even the first fits beside "+N", it stays, shortened), and opens on the one entry page inside that dashboard: the dashboard stays highlighted in the rail, and the entry's back link returns to its list. An entry reached from elsewhere — a link chip, the search, the Tags or Images view, a task's link — opens in "All entries". Rows and cards carry the same context menu as the module lists (Open in new tab/Duplicate/Rename/Delete); Rename edits the title in place, starting from the stored title (empty for an untitled entry); Enter saves, Escape cancels, an empty name changes nothing.

## Journal

The journal is the primary day-to-day writing space. Each entry has a title and a rich-text body. Besides the usual formatting (headings, lists, checklists, quotes, code, images, links), the toolbar inserts a horizontal rule, a table, a web link and a collapsible section around the selected text and aligns paragraphs, headings and images left, center or right — an image aligns on its own, since it is a block with its own width. Every entry uses this editor.

**Writing.** Typing `/` at the start of a line or after a space opens a list of what to insert — text, headings, lists, a checklist, quote, divider, a collapsible section, a table, images or a link to an entry; typing on filters it. Selected text gets a small menu above it for bold, italic, strikethrough, highlight, code, one of six text colours (also in the toolbar) and a link to a web address; the colours follow the theme, so coloured text stays readable in light and dark ones. A table gets a menu at its top edge for rows, columns and the header row, and its columns can be dragged wider or narrower. ⌘F (Ctrl+F), or the toolbar's magnifier, finds text across all of the entry's text blocks, the shortcut while reading too; while editing it also replaces one hit or all of them. While editing, the words and characters of the entry show under the text.

**Folding.** Every heading can be folded: a chevron beside it hides everything below up to the next heading of the same or a higher level. A collapsible section from the `/` menu does the same for its own content under a heading line. Both work while reading, start open or closed again the next time, and change nothing in the entry; the PDF export prints sections open.

**Images in the text.** Images can be pasted, dragged in from the file explorer, where they land between the paragraphs under the pointer, or chosen: the image button and `/` open a picker showing [Images](#images) to choose several from, numbered in the order they go in (a double click takes one right away), with **From the disk …** — or a drop onto the picker — for new files, which are taken into Images under their file name. An image field of a block uses the same picker for its one picture. A drag that starts on an image marks text from there, the image included, as one that starts in the text does; once the image is selected (a click), dragging it moves it, also into another text block of the entry. A selected image gets a menu for alignment, 25/50/100 % width and removing it; its handles resize it, keeping the size in pixels, so an image no longer grows and shrinks with the window. A photo that arrives as PNG is stored as JPEG — see [Image Storage and Cleanup](#image-storage-and-cleanup).

**Blocks.** An entry's body is a stack of blocks — text blocks, each with the full editor, and field blocks (below). In edit mode every block shows its type above it; hovering a block or typing in it reveals a grip to its left to drag it up or down and a "…" menu to duplicate or remove it, and a dragged block lifts off the page. Hovering between two blocks reveals a line with a "+" that inserts a new one there; "+ Add block" below the last block is always visible. Read mode shows none of this — the blocks flow like one document.

There is one formatting toolbar, pinned to the top while scrolling, acting on the text block you are typing in. A link added from "Linked entries" lands in the text block you last worked in; an image dropped from the file explorer or an entry dragged in from the left list lands where the pointer is, shown by a line or caret while dragging. Cancel reverts block changes along with the text. All of this applies to every entry, sigils included.

**Field blocks.** "Add block" offers eight kinds of field besides text: short text, number, date, choice, yes/no, checklist, link (to any entry) and image.
- **Read mode** shows a field as a small label with its value, in the same typeface as the text around it; an empty field is left out.
- **Editing**, each field has its own input — a date picker, a dropdown for a choice, a switch for yes/no, a list with "Add item" for a checklist, a search for a link, "Choose image" for an image.
- **Settings** sit in the block's section in the sidebar: the label, a choice's options (added, renamed, removed there), whether the field is hidden in read mode while empty, and "Fully read-only".
- Checklist items and yes/no switches can be toggled straight from read mode, unless the block is fully read-only.
- A field's value is part of the entry: search finds it, links in a link field count as the entry's links (and show in "Linked entries"), and images in an image field are kept by the unused-image cleanup.
- A link field names its target by its current title wherever its value shows outside the block — the info line, the properties panel and the PDF, HTML and Markdown exports, which name every link chip by its target's current title as the app does (and sorting, once dashboards can sort by block values): rename the linked entry and the new title appears. A `.emerald` file carries the links with ID and title as before. Only once the target is deleted does the name it had when the link was set show.

**Blocks from a newer version.** A block this version of Emerald cannot read — made by a newer version, of a kind it does not know, or with damaged data — shows only a short notice in its place ("comes from a newer version — update the app to see it", or "cannot be read, its data is damaged"), never its content: a loaded sigil from a newer version stays concealed. Such a block is not found by the search, appears in exports as that notice, still counts its links in "Linked entries" and the export's link lists, can be moved, hidden or removed, and is kept exactly as it is, so a newer app shows it again in full.

**Block settings bar.** A block with switches or a choice of its own (sigil, moon phase, astrology) shows them while editing as a bar at its top, in the look of the text's formatting bar — a switch is highlighted while on, a choice has one button per option; a change shows at once and Cancel takes it back; in read mode and in exports the bar is not there.

**Managing blocks in the sidebar.** While editing, a collapsible "Blocks" section below the Properties panel lists the entry's blocks: drag a row by its grip to reorder (no animation — the row jumps into place), the eye hides a block, and the "…" menu renames, shows the title as a small read-mode heading, duplicates or removes it. "Add block" (and, where templates apply, "Insert template") sit at the top of the sidebar body in edit mode, "Insert template" first, in the template editor too; "Add block" appends one. Clicking a row selects the block and jumps to it; its own settings, if any, open in a box right under the row.

A block you add ("Add block", a "+" line between blocks) or duplicate is selected the same way, with its sidebar settings open, and the entry scrolls to it and flashes it. If the sidebar is open, its "Blocks" section opens to show the new row; if the sidebar is closed, the block is still selected, but the section stays as you left it. Inserting a template selects nothing.

- A **hidden** block keeps everything in it — greyed out and marked while editing, absent in read mode.
- A text block with no real content (only empty paragraphs or line breaks) is also absent from read mode, without being marked hidden; while editing it keeps its blank space so it can still be written into.
- **Renaming** changes only what the block is called (frame, list, and the optional heading); an empty name goes back to the type's name.
- In read mode, an entry with more than one visible block keeps the list as an outline: clicking a row scrolls to that block and briefly highlights it.

All of this is part of the entry's text, so Cancel reverts it too.

**Your own blocks.** The **Blocks** view (rail, below Templates) lists the blocks you've built as a [collection](#collections) — icon, name, field count, and "Unsaved" for a draft left open elsewhere. The right sidebar holds the header: "New block", view (list, cards, or a timeline by month of last change) and sort (last changed, name); the search sits beside the title.

The list opens with a collapsible "Your blocks" section; below it a collapsible "Built-in blocks" section lists what "Add block" offers out of the box — text, every field kind and the sigil — as a plain, non-clickable list (text and the sigil have a description tooltip). Search filters both sections. With none of your own yet, a hint invites you to build the first; the built-in section stays regardless.

*Building one.* Clicking a block opens its page: a breadcrumb back to the list, icon and name as the title, and its fields below — add by kind (including **Text**, the same rich text editor as the Text block), label, reorder by the grip, remove. No code is needed — a "Ritual log" with date, choice and checklist, for example. The right sidebar holds the icon (emoji or image), the display rules (hide empty fields in read mode, show the block's title, fully read-only) and Done/Delete/Cancel; with the sidebar closed, Done and Cancel sit in the page's own top bar.

*Drafts.* Edits are a draft until Done; leaving the page with changes asks whether to save or discard (see "Leaving an edit" under [Navigation](#navigation)). A block left unfinished in another tab shows "Unsaved" in the list until you return. Drafts are written into the vault folder (`drafts.json`), so they survive a crash or restart. In a vault inside a sync service that file is re-uploaded after every pause in typing, and two devices editing the same vault can leave conflict copies of it, which Emerald ignores.

*Copies.* After Done the block appears under "Add block" in every entry, after the built-in ones. What lands in an entry is a **copy** with no link back: changing or deleting the block later changes nothing in existing entries or templates, and a copy's own labels, options and display rules can be edited in the entry.

*Deleting.* Deleting a block moves it to the Trash with an Undo toast and no question, leaving every copy untouched. Only when copies exist in entries or templates does a dialog offer to remove them as well: tick "Also remove it from N entries" and confirm a second time — that part can only be undone from a backup. "New block" followed by Cancel puts the new block in the Trash with Undo, like a new entry.

**Prefill.** Every field kind can be prefilled: tick "Prefill" on a field in the builder and give it a starting value — a checklist with its points, yes/no set to "Yes", a link pointing at a chosen entry, an image — and every new copy starts with it. Existing copies are unaffected, and a copy created before the prefill was added keeps its own value when the block updates.

**Link filter.** A link field can be limited to categories: in the builder, tick the categories under the field (and "Uncategorized") and its search offers only entries and tasks of those. The filter belongs to the block, so every new copy and template carries it; it is not changed inside an entry. A link already set stays, whatever its category; with no box ticked everything is offered; a category that no longer exists is ignored, and entries of a category in the Trash count as uncategorized. The charge picker of a sigil is never filtered. An import does not carry the filter's custom categories over; there only its built-in categories and "Uncategorized" still apply, or everything is offered if nothing is left.

**Where a field shows.** Every field in the builder has three small switches beside its name, each explained by its tooltip: **Info line** (the value in lists and dashboards next to the date — the short form shows the value alone, the detailed one "Field: value"), **Sidebar** ("Field: value" in the entry's properties, marked as coming from the block) and **Filter and sort** (the value is offered to dashboards for filtering and sorting; the controls for that are still to come). A new field starts with the sidebar on, filter and sort on for date, number, choice, yes/no, link and short text, and the info line off; an image can be shown in none of these, a long text not filtered by. Fields appear in the order they have in the block. The switches belong to the block: every new copy and template carries them, through export and import too, and an entry's copy can change them in the block's sidebar. A single field added through "Add block" has them too, all off. A long text shows its beginning, a checklist "done/all", an empty field nothing; of two copies of the same block in one entry, the filled one shows.

**Moon phase.** A block ("Add block" › Moon phase) shows the lunar phase of the day the entry was created — symbol and name, nothing to keep up. In edit mode, the bar at the top of the block switches "Moment" to an own moment: the block then shows a date-and-time field and the phase at that moment, kept with the entry (and, set in a template, in every new entry made from it). The phase itself is worked out whenever it is shown, never stored: following the entry, a duplicate gets today's phase, an imported entry the phase of the file's date; an own moment travels with the block. It also gives the entry its icon (unless the entry has an icon of its own), shown in lists, tabs and beside the date on the entry page, a row in the Properties sidebar, the detailed info line and exports. A new entry in Journal or Dream Journal starts with it through their built-in start templates; any other entry can get it too.

**Astrology.** A block ("Add block" › Astrology) shows where the sun, the moon and the planets stand — one line each with symbol, degree and sign, such as "♂ 14° Leo", and ℞ when a planet moves backwards — and the planet of the day (Sunday the sun, Monday the moon, Tuesday Mars, Wednesday Mercury, Thursday Jupiter, Friday Venus, Saturday Saturn), at the moment the entry was created or at an own moment, chosen in the block's bar as for the moon phase. The bar switches each body (by its symbol, ☉ ☽ ☿ …, its name as tooltip) and the day's planet on or off: the seven classical bodies and the day's planet start on, Uranus, Neptune and Pluto off; set in a template, the switches hold for every new entry made from it. It uses the tropical zodiac and the computer's time zone; the positions are worked out offline whenever they are shown, never stored (only the own moment and the switches are kept); right at a change of sign it may be off by a few minutes. Sun and moon also go into the Properties sidebar and the info line (short: the sign, detailed: with the degree); the export shows every line switched on. It is in no built-in start template.

**Bindrune.** A block ("Add block" › Bindrune) binds runes of the elder futhark into one sign. Above stand the 24 runes as tiles, each with its name as tooltip; a click chooses a rune or takes it out again, and the chosen ones are highlighted. The chosen runes lie over one another on a shared stave — a rune with one main stave stands with it in the middle, the others are centred. One opacity and one stroke weight hold for all of them, and "Hide all" takes them out of the picture for a while without unchoosing them. On top you draw freely with the sigil's tools and colours, the runes as a layer of their own below, on a background chosen with "Background …" in the block's menu. Without a background the runes take the design's text colour, and in exports they are dark; the HTML export lays a light ground behind such a picture, so the runes show in its dark view too. Read mode shows the bindrune as a picture with the shown runes' names below it, lists show their signs in the entry's info line, the search finds the runes by name, and PDF, HTML and Markdown exports show the picture with the names. The rune signs come in a font of their own that ships with the app, so they look the same on every system and in a PDF. A new entry in Bindrunes starts with a bindrune and a text for notes.

**Linked entries.** The Properties sidebar's "Linked entries" field (above the tags) lists everything the entry links in its own text — entries and tasks — read directly from the content rather than kept as a separate list. A hidden block (the eye) adds nothing to it unless its kind of block says so, and "include linked entries" in the export follows the same rule. The chips are grouped by category under small headings.

**Links to deleted entries.** Deleting an entry or task leaves the links to it where they are: nothing in other entries is rewritten. Such a link shows dimmed and struck through, under the title it had, with "Deleted or in the trash" as its tooltip, and leads nowhere. In "Linked entries" it is listed last, marked "Deleted", and while editing its "×" removes it from the text. Restoring the target from the Trash makes every link to it work again. The same holds for a link in a block's link field, and for PDF and HTML exports, which print it struck through. A task's links set by hand (on its row in Tasks) store no title: while the target is in the Trash they read "Deleted", struck through; deleting the target for good removes them (for an entry, the next time the vault is opened). A link chip in a task's description behaves like a chip in an entry: it keeps its stored title, struck through, until it is removed from the text.

- In edit mode, searching (up to 50 matches, most recently updated first) and picking a result appends the link to the end of the entry as its own block — a divider, the linked item's category as a heading, then the chip; one block per link. The view jumps to it and briefly highlights it. An entry with no text yet gets its first link block without the divider. A result is picked by click, or with the arrow keys and Enter (Enter takes the highlighted one, the first unless moved); the same holds for a link field's search.
- Clicking a listed link does the same jump-and-highlight (or navigates to the target if the link somehow isn't in the text).
- The "×" removes it — the whole block if it is one of these appended blocks, just the chip if it sits inline in running text.

Every entry has the same field. Links are included in Markdown and Emerald exports.

**Changing the category.** An entry has no type: what it is follows from its category, and the dashboards show the categories of their filter (Journal: Journal, Dream Journal; Practice: Sigils, Altars, Ritual, Bindrunes; Knowledge: Deities, Crystals — in a fresh vault). Every entry opens on the same page with the same Properties panel — category, icon, cover image, the rows its blocks add (such as the moon phase), linked entries, tags. Choosing another category in edit mode is all it takes to "move" an entry; Cancel takes the old category back with the rest. Id, title, content, tags, number, icon, cover image and creation date stay, and every link, task link and prefilled link keeps working. The content stays as it is — a start template applies only when an entry is created. The open page stays in the dashboard it was opened from.

**Tags.** Free-form labels shared across the app. Renaming a tag changes it on every entry at once. The Tags view is a [collection](#collections): in the list a click on a tag opens the entries carrying it below, each with its icon, category and date of last change and the same context menu as in every entry list, and a click on one opens it in "All entries"; on a card a click renames the tag. It sorts the tags by name or by how many entries carry a tag, and the entries under them by their own sort in the sidebar ("Entry sorting": last changed newest or oldest first, or by name A–Z or Z–A), and filters by where a tag is used (in entries, only elsewhere, nowhere). A tag without entries that templates, tasks, pictures in [Images](#images) or the filter of a dashboard use is not "unused": it reads "only in" followed by those places, joined with a proper "and" in the app's language; opened, it says that no entry carries it and names them, the dashboards by name. Deleting a tag still carried by entries warns first, naming how many; Undo, or restoring it from the Trash, puts it back on all of them. A tag in the Trash disappears from its entries until it is restored; deleting it for good removes it from them, including entries in the Trash.

**Untitled.** A new entry or task has no title until you type one. Wherever a title is shown — lists, cards, tabs, search, the Trash, link chips and pickers, task links, exports — an empty one reads "Untitled Entry" (or "Untitled Task") in the app's language; renaming starts from an empty field. A duplicate of an untitled entry is called "Untitled Entry (Copy)". An imported `.emerald` or Markdown file whose title is the "Untitled …" an export wrote for an empty one comes in untitled.

**List views.** The Journal dashboard is a dashboard like any other (see [All Entries and Dashboards](#all-entries-and-dashboards)): four layouts (List, Cards, Cards in full width, Timeline), four sort orders (newest first, oldest first, A→Z, Z→A — a fresh vault sorts the journal by creation date), a Grouping toggle that groups by category, and a category filter.

- Search filters by title *or* tag name.
- **Timeline locks out A→Z/Z→A and the Grouping toggle** — they're greyed out with a tooltip, since the timeline orders by date and groups by month on its own (ascending if the list was sorted oldest first, otherwise newest first). The chosen sort applies again once the timeline is left.

**Context menu.** Right-click any entry in the list or sidebar to Duplicate, Rename or Delete it — most menus also offer *Open in new tab*. The menu draws above everything and stays inside the window, flipping towards the cursor near an edge. See [Context Menus](#context-menus).

## Knowledge

Knowledge stores reference entries about anything relevant to your practice: deities, crystals, symbols, concepts, spells, and more.

**Categories.** An entry can belong to one category from the shared list — see [Categories](#categories) for how it works, including grouping and the category filter.

**Icons.** Every entry takes its icon by one rule everywhere — dashboards, lists, tabs, the left list, link chips, exports: its own icon (an emoji or an image), else the one a block gives it (the moon phase block: the phase's symbol), else its category's emoji, else 📄. Image icons from remote `http(s)` addresses are not rendered; only uploaded icon files of the vault are. A picture chosen as an icon — of an entry, a template, a block, a language or a dashboard — first opens a small cropping window: drag the picture (or move it with the arrow keys) and zoom with the slider, the scroll wheel or + and − until the part you want sits in the icon's frame, then Apply; Cancel keeps the icon as it was. Only the square cut-out is stored, at most 128px — an animated GIF becomes a still picture; to change it, choose the picture again.

**Sort and view.** The Knowledge list starts sorted A–Z, as cards grouped by category; the sort and the view are the dashboard's own (see [All Entries and Dashboards](#all-entries-and-dashboards)).

**Cover Images.** A banner image shown at the top of the entry in read mode. It is a picture of Images.

## Practice

Practice tracks magical workings: rituals in progress, ongoing practices, servitors, and sigils.

**Categories.** The same shared list as Knowledge and Tasks — see [Categories](#categories). Its two built-ins belong here: **Sigils** (see [Sigil Workflow](#sigil-workflow)) and **Altars** (see [Altars](#altars)).

**Status, end date and version are yours to build.** Practice entries have no fixed status fields: a block of your own in the Blocks view (say, Active — yes/no, End date, Version) is added via "Add block", and a yes/no field can be toggled straight from read mode. Filtering the list by block values is planned.

**Icon and Cover Image.** Practice entries use the same icon rule and cover image as Knowledge entries (see [Knowledge](#knowledge)). A row shows "category · last changed"; a sigil with a target date appends "Target date: …" in rows, cards and under a tag, and the left list shows it short with an icon (the full text as tooltip) — even when the sigil block is hidden.

### Sigil Workflow

A sigil is one block — **Sigil** — alongside text and any other block. It holds three parts: calculator, drawing and charge, each under its own heading. A new entry in the **Sigils** category starts with a sigil block and a text for notes (through the built-in template assigned there, see [Templates](#templates)); any other entry can add one via "Add block". In edit mode the bar at the top of the block switches each part on or off (all on to start with); a part switched off keeps what it holds.

1. In the calculator, write the intention and use "Reduce automatically" or "Reduce manually" to get the letter bank — each letter once. Tick letters off as you work them into the drawing.
2. Draw the sigil in the drawing part, a spare paint editor (the canvas editor fixed on one drawing): a pen that follows the pressure of a stylus, the line (Shift for 15° steps), an eraser, seven colours or any other and the brush size right in the bar, a grid to snap to, drawing in symmetry (mirrored, four quarters, or radial with 3–16 rays), selecting strokes with a rectangle, a lasso or a click to move, scale, turn, copy or delete them, moving a layer's strokes at once, undo/redo, clear and zoom. Shapes, the paint bucket, the picker and layers belong to Painting and the canvas; a sigil drawn with them keeps what they drew. **Background …** in the block's menu while editing lays the drawing on a colour, a gradient or a picture from "Images" (with a tint to darken or lighten it), as on a canvas; the saved picture of the drawing carries it, so read mode, cards and exports show it, and a template brings it along. On a light background the pen starts dark. A loaded sigil keeps its background.
3. In the charge, optionally set a reveal date and link a charging technique (any entry; "×" in "Linked entries" removes it again), and choose what charging locks — the whole entry, or only this sigil.
4. In read mode, charge the sigil — optionally after a timer — and confirm.

While charged, the sigil's calculator and drawing are hidden (also in search) and left out of PDF and Markdown exports until the reveal date (in an HTML export they are covered, with a switch to uncover them); a charge without a reveal date hides them until you unload it. From the reveal date on they show again, still locked. A loaded charge stays visible even when its part is switched off, so the sigil can always be unloaded. "Unload sigil" (with confirmation) lifts the lock. A charge that locks the whole entry disables Edit, with a tooltip saying why.

Duplicating keeps the charge: a duplicated entry or block comes out just as loaded, hidden until the same date. Saving an entry as a template, and inserting a template, work the same way: a drawn or loaded sigil comes along as it is. A new entry from a template whose loaded sigil locks the whole entry opens for reading until the sigil is unloaded.

### Servitors

Servitors use the standard entry editor with no special fields. File them under whichever category fits — including one you name "Servitors" yourself.

## Altars

An altar is an entry in the built-in category **Altars** (🪔), a virtual arrangement of pictures and symbols on a canvas. A new entry there starts, through the built-in template "Altar", with an **Altar block** on a night background and a text block for notes. Altars are listed, searched, tagged, linked from texts and tasks, exported and trashed like every other entry; there is no separate Altar section. Any other entry can hold an Altar or a Canvas block too ("Add block").

**The Altar block** is the Canvas block (see [Images](#images)) with "Images" below it while editing: two rows of pictures to scroll sideways, a search, and a tag filter.

- **Search and tag.** The search finds pictures by name. A tag chosen in the strip's head shows only the pictures carrying it, and is saved with the altar, so each altar can keep its own selection; its × shows all again. A new altar starts with the tag "Altar Library"; a vault without it gets it with the first picture added there.
- **Placing pictures.** Drag a picture onto the canvas, or click it to place it in the middle of what is visible; each comes in its own proportions at a third of the canvas's shorter side.
- **Adding pictures.** The "+" opens the Add images dialog with the strip's tag set. Files dropped onto the canvas from the disk go into "Images" under their file name, with the strip's tag, and onto the canvas where they were let go; pictures taken from the disk through the picture button in the tool column carry that tag too.
**Editing the canvas.** In edit mode the canvas works like a design tool, laid out like painting a drawing: the tools in a column on the left, a bar above for undo and what the selection has, the element list on the right. A block's settings in the sidebar choose what it offers (shapes, text, symbols, drawing, and for the Altar block "Images" below); switched off, nothing new of that kind is added, and what is on the canvas stays.

- **Tools.** Select (V), rectangle (R), ellipse (O), polygon (G), star (S), text (T) and drawing (P), and the picture button, which opens the picture picker. Drag on the canvas to draw the element in that size (Shift: a square), or click to place it at its usual size; afterwards the column goes back to selecting. Escape drops a tool.
- **Handles.** A selected element shows a frame with handles: the corners scale it (pictures and text keep their proportions, Shift frees them), the round handle above rotates it (snapping near the right angles, with Shift to 15°). A click only selects: dragging starts after a few pixels of movement and the element keeps the spot where it was grabbed. Locked elements are click-through.
- **Several at once.** Shift-, ⌘- or Ctrl-click adds to the selection, a drag on an empty spot draws a frame around what to select, ⌘A selects everything. Moving, scaling, rotating and the toolbar then apply to all of them.
- **Guides.** While moving, edges and centres snap to the canvas's edges and middle and to the other elements, and a pink line shows where; Alt moves freely.
- **Shapes and text.** The tools add rectangles, ellipses, polygons and stars, and text boxes. A shape gets a fill and an outline from twelve colours or any other, a rectangle rounded corners, a polygon 3 to 12 corners and a star 3 to 12 points, like the shapes of the paint mode. Text is typed in place (double-click or Enter to change it), wraps at its box, and takes one of three fonts, a size, bold, italic, alignment and a colour; its side handles change the width, its corners the size.
- **Symbols.** The sparkle in the tool column opens a library of symbols drawn for Emerald, in seven packs: planets (with the lunar nodes), the zodiac with the aspects, alchemy (elements, salt, sulfur, mercury, the metals, antimony, the philosophers' stone), the 24 runes of the Elder Futhark, occult signs (chaos star, inverted pentagram, unicursal hexagram, septagram, triple moon, triquetra, Leviathan cross, lemniscate, Eye of Horus, valknut, helm of awe, Mjölnir, spiral, triskele, ouroboros, witch's knot, caduceus), the twenty letters of Ogham, and sacred geometry (tree of life, seed and flower of life, Metatron's cube, pentagram and pentacle, hexagram and seal of Solomon, heptagram, octagram, vesica piscis, ankh, Monas hieroglyphica, eye of providence and more). A search finds them by name across every pack. A picked symbol is drawn on the canvas like a shape (a click puts it there, a drag gives its size; Y draws the last one picked again). It is made of lines: the bar sets their colour and weight, a fill for its closed parts, and swaps it for another symbol.
- **Your own symbols.** Select a drawing on the canvas and choose "Save as symbol" in the bar: it shows the drawing as a symbol, takes a name, and puts it into "My symbols" in the library, where it is placed, coloured and scaled like the others. A symbol has one colour: pen strokes and fills become its filled parts, lines and outlined shapes its lines; eraser strokes and pictures are left out. A trash button on a symbol in "My symbols" removes it (with undo); what is already placed stays. The rail's [Symbols](#symbols) view shows them all, to rename and delete. Your symbols are kept in the vault and travel with every backup.
- **Arrange and align.** Restack by dragging in the element list, or bring forward and send backward with ⌘] and ⌘[ (with Shift: to the front and back); the toolbar aligns edges or centres of the selection, or of one element on the canvas, and makes even gaps between three or more; a group counts as one element there.
- **Rulers and guides.** The ruler button at the bar's end shows rulers right along the top and left edge of the canvas, in its pixels; they tint where the selection lies and notch where each guide is. Drag from a ruler onto the canvas to pull out a guide line; elements snap to it while moving. Drag a guide to move it, back onto a ruler to remove it; the lock beside the ruler button fixes them. Handles snap to guides and to the canvas's edges and middle while scaling, pictures keeping their proportions. Guides and the lock are saved with the block.
- **Right-click menu.** A right click on an element offers cut, copy, paste, duplicate, bringing forward and sending back, grouping, locking, hiding and removing, with the keys for each. On the empty canvas it pastes right where you clicked, selects everything, fits the view or switches the rulers. A right click on a locked element unlocks it.
- **Keyboard shortcuts.** Press ? or the keyboard button at the end of the bar to see every key and gesture of the canvas, or of the drawing while you paint. On Windows and Linux the keys are named as on the keyboard in the app's language (Ctrl/Strg, Shift/Umschalt, Del/Entf …), and so are they in the tooltips and the right-click menu; ⌘ stands for Ctrl there. `[` and `]` for the brush size work where they need AltGr or ⌥ too.
- **Element list.** The layer button at the bar's end opens a list of the elements over the canvas's right side, top first, each with a small picture and its name: click to select (Shift adds), drag a row to restack, the eye hides and the lock locks. Below the list sit the selection's opacity and buttons to duplicate and remove it; it looks and works like the layer panel of the paint mode.
- **Groups.** ⌘G (or the group button under the element list) groups the selected elements, ⇧⌘G ungroups them. A click on the canvas then takes the whole group, which moves, scales and turns together; a double click picks one member, and in the list a group shows as a row with its members under it. Groups are saved with the block.
- **Undo** (⌘Z, ⇧⌘Z) covers everything done on the canvas during the edit; the entry's Cancel returns to the state before it.
- **Keys.** Arrows nudge (Shift: further), Delete removes, ⌘D duplicates, ⌘C/⌘X/⌘V copy, cut and paste, Escape clears the selection.
- **Zoom.** Pinch or ⌘ (Ctrl) with the wheel zooms at the pointer, a mouse notch by at most a quarter, the wheel pans, Space or the middle button with a drag pans too; the small bar in the canvas's corner zooms, and a click on its percentage fits the canvas again (⌘0).
- **Drawings.** The pen in the tool column adds a drawing and starts painting in it at once: the paint tools of a Painting (**Painting**, under [Images](#images)) take the toolbar, and a dashed frame shows the drawing's edge. Double-click or Enter paints in a drawing again; Escape, Done or a click beside it ends painting. A drawing is moved, scaled and rotated like any element, and undo covers its strokes too.
- **Saving as a picture.** "Save as picture" in the block's menu while editing, or under "Actions" in the properties panel while reading, opens the export dialog: PNG, JPEG or SVG, the whole canvas or only the selection's box, at a factor or a typed width or height, with the background or transparent (JPEG always has one). An SVG holds each picture at no more than twice the size it is shown, as a JPEG unless it has transparent parts, so a photo does not swell the file. The file is named after the block and the day, and saved where you choose.
- **Backgrounds.** The background button at the end of the canvas bar sets the canvas's background: no fill, a colour, or a linear or radial gradient of two or three colours (a linear one at any angle, a radial one from the top, middle or bottom), a picture over it, chosen with the picture picker, that fills the canvas or fits into it, and a tint over both that darkens or lightens it by a chosen strength. ⌘Z takes it back like any other step, a dragged slider as one.

Read mode shows the canvas as it is; the entry's card and its exports show the picture made of it when editing ends with Done.
## Navigation

**Loading screen.** On startup, before the app is ready, a loading screen covers the window: a breathing emerald gem with twinkling facets, the wordmark and a progress rail, on the app's own dark background. It fades as soon as your vault's data (or, without one, the [vault picker](#vaults)) is ready, however fast that is, and comes back while a vault chosen in the picker opens. If a password question comes first, the loading screen returns after you answer it and stays until the vault has loaded; a keychain prompt does not count against its time limit. **View → Show Loading Screen** replays it; a click or Escape closes it.

**Window title bar and frame.** The app draws its own title bar: the Emerald logo (decoration, centred above the rail), on Windows and Linux one menu button holding Switch Vault…, Check for Updates…, About Emerald App and the Edit and View menus, a magnifier for [Search](#search) (hidden while no vault is open), back/forward through the view history, the Export and Import buttons, the open tabs, and — on Windows and Linux — the minimise / maximise / close buttons. macOS keeps its native window buttons and menu bar, so its title bar shows only search, navigation, Export and Import. The minimum window width is 720px. Over the [vault picker](#vaults) the title bar holds only the logo and, on Windows and Linux, minimise and close.

The title bar, the rail and the left entry list share one plain background with no dividers, framing the window; the main content and the right sidebar form a rounded surface on top of it, so an entry's content and its properties read as one while the navigation stays in the background.

**Left sidebar structure.** The left sidebar has two parts side by side:

1. A narrow icon **rail**: a plus and All entries, then the dashboards in their order (Journal, Practice, Knowledge and your own — see [All Entries and Dashboards](#all-entries-and-dashboards)) and Tasks, then Lexicon, then Templates and Blocks at the top, the groups set apart by space; at the bottom, Symbols, Images, Categories, Tags and Trash, then Settings and the start page. The rail scrolls without a bar when the window is too low. Clicking a navigation icon switches the main view of the active tab — it never opens a new tab. The open view's icon is highlighted (also while an entry inside it is open). The start page button (a grid of four squares) opens the [start page](#vaults). The plus opens a window with a search field and tiles in groups. First the dashboards in rail order, each as a heading over its categories: a click creates an entry in exactly that category, with its start template (else the default template), and opens it in that dashboard; a category shown by several dashboards stands under each. All entries offers "Uncategorized", and a dashboard that filters by no category (only by tags, or not at all) one "Entry" tile that creates as its own "New entry" does. Categories no dashboard shows follow under "More categories". Last, "Collections": Task, Category, Tag, Template, Block, Language, Image and Dashboard, each doing what its view's own "New" does — a task as a new row ready to be named, a category, tag or image by opening its view with the dialog or row for a new one. Symbols have no tile: they are made from a drawing. Typing filters the tiles by their name or their group's, ignoring case and accents; Enter in the search takes the first tile left, which is marked — with nothing typed, "Uncategorized" under All entries. The arrow keys move from the search into the tiles and between them (up and down to the nearest tile of the next row), Tab runs through search and tiles, typing on a tile goes on in the search, and Escape or a click beside the window closes it.
2. A resizable, collapsible **entry list** showing either every entry and task together (**All entries**, in the order of the dashboard All entries), one dashboard's entries (in that dashboard's order) or the tasks — chosen in Settings → Sidebar; a dashboard that is deleted falls back to All entries. It has its own search, inline rename (from the context menu, starting from the stored title) and a context menu (Open in new tab/Duplicate/Save as template/Rename/Delete — Tasks offers Rename/Delete). An entry's row shows its icon, category and the date its dashboard sorts by, the same as on the dashboard and under a tag. Task rows show a completion checkbox (in the All list a static checkbox icon). Every row can be dragged into an editor to insert an internal link — Tasks included. The list caps how many entries it shows (Settings → Sidebar: 10/25/50/100 or all); a "Show more" row reveals the next batch. With "all" it fills in as you scroll, so a vault with thousands of entries opens it at once. Creating items happens through the rail's plus and the dashboards; the entry list has no "New" button.

The rail has no toggle buttons: **View → Entry List** and **View → Properties** collapse and expand the two sidebars (with a checkmark for their state), animating their width. **View → Reset View** restores the sidebar widths and brings back a hidden rail, entry list or right sidebar — without the rail, Settings and the start page would be out of reach. **View → Lock View** (with a checkmark while on) fixes the widths of the entry list and the right sidebar: their edges can no longer be dragged. Hiding and showing the sidebars and Reset View keep working, and the lock survives a restart.

**Back link above the title.** An open entry shows a small row above the title: a chevron and the name of the dashboard it was opened from, which goes back to that list without closing the tab, and on the right the entry's date (the one that dashboard sorts by, with the icon a block gives the entry, such as its moon phase) — replaced by "Editing…" while you edit or have unsaved changes. The library pages (a block, a template, a language) show the same row; a block or template page, which is always being edited, shows "Editing…" from the start and "Unsaved" once something changed, and its tab carries the same editing dot as an entry in edit mode.

**Right sidebar action bar.** Edit, Done, Delete and Cancel for an open entry sit in one action bar pinned above the Properties panel — not in the entry's header, and not on double-click. In view mode it shows Edit; while editing, Done, Delete (where it applies) and Cancel. An entry whose loaded sigil locks the whole entry keeps Edit visible but disabled, with a tooltip saying the sigil has to be unloaded first.

**Cancel.** Cancel restores the entry as it was when editing began — title, body, tags, category, icon and cover image — even if autosave or the Properties panel already wrote in-between changes to disk. That includes a category changed while editing: Cancel gives the entry its category back. Looking into another tab meanwhile doesn't change that. Restarting the app keeps what you typed — and a changed category — and starts a new edit from there.

If the entry was just created and never confirmed with Done, Cancel moves it to the Trash with the same undo toast as Delete. A new template or block behaves the same ("New template"/"New block", then Cancel), and so does a task that was just created and never named (Escape in its title field).

**Leaving an edit.** An edit ends with Done or Cancel. Leaving a changed entry any other way — clicking elsewhere in the same tab, Back/Forward, closing its tab, switching vaults, restoring a backup, installing an update, closing the window — asks what to do with the changes:

- **Save** (like Done), **Discard** (like Cancel — a brand-new entry goes to the Trash), or **Keep editing**. Escape, the X and a click beside the dialog mean Keep editing.
- Switching to another tab does not ask — the edit simply continues there. Closing a background tab with changes brings it to the front first, so you see what the question is about.
- Without changes, nothing asks.
- If the question came from the Settings window or on the way to the start page (an import, an update, a vault switch), **Keep editing** closes the Settings window too and stays on the page.

The same applies to the page of one of your own blocks or a template.

**List header, split between the main area and the sidebar.** While a list view is showing — All entries and every dashboard, Journal, Practice, Knowledge, Tasks, Trash, Categories, Tags, or the Blocks, Templates and Lexicon lists — its title and search sit above the list in the main area. Everything else lives in the right sidebar while it is open: the view's actions (a labelled "+ New …" button; Trash shows select-all and bulk delete instead), then view and sort as two rows of icon toggles, then the always-visible filter panel. Closing the sidebar hides those parts and gives the list the width back.

**Internal link chips.** Links inserted with `[[` render as chips in both edit and view mode. A link can point at an entry (an altar too) or a Task — offered by the `[[` popup, the link picker (the toolbar's link button), and by dragging a row from the left entry list. Entries hold links, and so does a task's description. Clicking a Task chip opens the Tasks view, highlights the task and opens its dialog. A middle click on a chip opens its target in a new tab, in edit mode too, so the entry being edited stays; while editing, a left click does nothing. The link picker's tabs (All/Entries/Tasks) are icons, each with its match count.

## Search

The magnifier in the title bar opens the search: one field, results beneath it, over everything in the current vault. Matches come from entries (altars included), Tasks, pictures of "Images", tags, categories, and the Lexicon's languages and words. A title match ranks above a tag match, which ranks above a match in body text; ties go to whatever was updated more recently. Body-text matches start at two typed characters, so a single letter doesn't return most of the vault. A task is found by its title, its tags and the text of its description.

Each result shows what it is (entry, task, category …) and, for an entry, its number (e.g. `#12`). A body-text match shows a snippet with the word highlighted. An entry opens in "All entries", a category in the Categories view. A word shows as "term – translation" and opens its language. An untitled entry is found by its "Untitled …" name.

50 results show at once. Results are ranked as one list across all modules before being cut into pages; a "Show more" row (or Arrow Down on the last result) reveals the next 50. Once everything shows, Arrow Down wraps back to the top.

Keyboard: Up/Down moves the highlight without leaving the field, Enter opens, Ctrl/Cmd+Enter opens in a new tab, Escape closes (the × in the field clears just the text).

Entries open directly, in "All entries". Tasks and tags have no page of their own: opening one goes to the Tasks or Tags list, scrolls the row into view and marks it for as long as it is the row you navigated to; a task also opens its dialog. Opening a task also clears any search, filter or collapsed group (category or due date) that would hide it, expands its parent tasks if it is a subtask, and turns on "Show completed" when the task or one of its parents is completed.

There is no keyboard shortcut to open the search. Templates and your own blocks are not searched — they are libraries you insert from, not entries you open.

## Tabs & Workspace

Emerald has browser-like tabs, so you can keep several things open at once — for example writing a journal entry while referencing a Knowledge entry and a practice entry. You can:

- Open entries and any other view in tabs, and switch between them.
- Close tabs individually, or with a middle-click on the tab.
- Drag tabs left/right to reorder them.
- Scroll the mouse wheel over the tab bar once more tabs are open than fit.
- Open an entry in a new tab with middle-click.
- Create a new empty tab from the tab bar.
- Reopen the app and continue with the same tabs in the same order.
- Use Back/Forward per tab — every tab has its own history. The mouse's back and forward buttons do the same as the two arrows in the title bar, also when mouse software such as Logi Options+ remaps them. So do a keyboard's browser back/forward keys and, on macOS outside text fields, ⌘[ / ⌘]; while a dialog is open, they do nothing. Back or Forward at the end of the history does nothing, and does not ask about unsaved changes.

Opening an item in a new tab (middle-click, "Open in new tab", Ctrl/Cmd+Enter in the search) always makes a new tab, even if the item is open elsewhere.

**What Emerald remembers.** Two kinds of things, with one rule each:

- **Preferences stay, per vault** — how each list looks (view, sort, grouping — the dashboards, Journal, Practice and Knowledge included, stored with the dashboard), which groups and sections are collapsed, Tasks' "Show completed". A vault opened for the first time starts from the defaults.
- **Working state lasts for the session** — searches, filters and the Trash selection. Switching to another module and back finds them as you left them; a restart, a vault switch or restoring a backup starts clean.

The window layout — open tabs, which sidebars are open, their widths — belongs to the app rather than to a vault; settings live in the vault (see [Settings](#settings)).

## Templates

A template is a pre-filled starting point for an entry: an optional title, a block stack — the same content an entry has — and tags. The **Templates** button sits in the left rail next to Blocks. The [collection](#collections) lists templates under a collapsible "Templates" heading with its own view (List, Cards, or Timeline by month), sort (date or name) and a filter by tag; each row or card shows the icon, the name, and "Unsaved" while a draft is open.

Clicking one opens its page — name as the title, the title new entries get, and the block stack — which works like a block's own page (see "Your own blocks" under [Journal](#journal)): edits are a draft until Done, leaving with changes asks first, and an unfinished page in another tab shows "Unsaved" in the list.

**A template is copied, and that is all.** Whatever it puts into an entry stays there unchanged; changing or deleting the template later changes no entry, nothing asks about updates, and nothing counts where a template was used.

**Start and default template.** Every category can have a start template, chosen in three places that all show the same: under Categories in the category's dialog (a click on it — for the built-in categories the dialog only offers the template); in the Templates view, under "Category start templates", a picker per category that applies at once, with a note saying which categories start with the default template (or empty, while none is set); and on a template's page, under "Starts in", the categories to tick or untick — saved with Done, taken back by Cancel; a category starting with another template names it, and ticking it replaces that one. Below the template list, "Default template" picks the one for entries without a category and categories without a start template of their own; "None" starts them empty. Each of the eight start categories begins with a built-in template of its own (what each holds is listed under [Categories](#categories)); they can be edited, swapped or deleted like any other.

**When an entry is created,** the start template of its category is copied in — a new entry from a dashboard starts in the first category of that dashboard, with the first tag of its filter — or else the default template, or nothing; a template in the Trash counts as none. A notice above the block stack offers Undo. Changing an entry's category later never touches its content.

**Inserting one by hand.** "Insert template" in the blocks sidebar opens a searchable list of all templates. The blocks go below the content (into an empty entry they replace the empty text); an entry without a title takes the template's title, and the template's tags are added. Every entry's context menu offers **"Save as template"**, which creates one from the entry's current content (unsaved edits included) and opens it.

**Duplicate** on a template makes an independent copy, which no category starts with yet. Deleting a template moves it to the Trash with an Undo toast; meanwhile its categories start with the default template, and restoring it brings it back as their start template. "New template" followed by Cancel puts it in the Trash with Undo; after Done it stays. Exporting a template as `.emerald` carries no start template: which template fills new entries is this vault's decision.

## Tasks

The Tasks module is a hierarchical task manager with categories, priorities, due dates, tags and links to any entry or task. Its list is a [collection](#collections): search beside the title; "New task", view, sort, grouping and the filters in the right sidebar, laid out like every other collection. Tasks stay selectable in the left entry list and keep their button in the rail.

**Description, due date, tags.** Besides title, priority and category, a task holds a description (formatted text, pictures included), a due date (a day, no time) and tags from the shared tag list. They travel with every backup and `.vault.emerald` file, a merge maps their tags onto the vault's own, and pictures in a description are never cleaned up as unused; "Images" names the task among the places a picture is used. The row shows the tags and the due date; the description and editing the due date and tags are in the task's dialog.

**Dialogs.** "New task" — the button in the list and the rail's plus — opens a dialog with everything a task holds: title and description (the app's text editor, with its toolbar and `[[` links) on the left; category, priority, due date, parent task, tags and links on the right. It starts in the category the filter shows, if it shows exactly one, and at Medium. Only "Create" makes the task; Cancel and Escape leave nothing behind. A created task is brought into sight: search and filters that would hide it are cleared, its group and its parent open. A click on a task — on its row, on a subtask, in the left list or a search result — opens the same dialog for that task: every field is changed in place and saved at once, as on an entry, with no Save button; the tick, the subtasks (tick, open with a click, add by name) and Delete (into the Trash with Undo) come with it. Escape closes the dialog; while a suggestion list or a search menu inside it is open, Escape closes only that.

**Row.** Tick box, the subtask chevron, the title, then the task's tags and links in one line (as many as fit whole, the rest as "+N" with their names in its tooltip — the title comes first: in a very narrow row even "+N" gives way), on hover Add subtask, category and link, then the due date ("Today" in green, an open task past its date in red) and the priority flag.

**Categories.** Tasks use the shared category list — see [Categories](#categories). None is built in on the Tasks side. Category headers show the emoji, name and a task count.

**Subtasks.** Tasks nest to any depth; subtasks are indented under their parent and can be expanded or collapsed. Completing a parent completes all its subtasks (and vice versa); only the ticked task gets a new "last changed" date. Deleting a parent moves it to the Trash together with all its descendants, as one item: restoring brings the whole branch back with its links, and deleting it for good takes every subtask along. A subtask restored on its own while its parent is still in the Trash comes back as a top-level task.

**Priorities.** Low, Medium or High, shown as a coloured flag (green, yellow, red) and changed from a dropdown on each row.

**Links.** A task can link to entries (altars included) and other tasks — set by hand (the row's link button and the menu open the link picker, the dialog has a search) or by a link chip in its description. Both kinds count alike: they show on the row and in the dialog, and the task counts as linking to the entry. In the dialog a link set by hand has a "×"; one that stands only in the description is drawn dashed with a pen mark and goes when the chip is removed from the text. A link that is both stays set by hand when the chip goes. A click on a linked entry or task opens it — on the row and in an existing task's dialog, which closes. A link set by hand whose target is in the Trash reads "Deleted", struck through and not clickable; deleting the target for good removes it (for an entry, the next time the vault is opened). One in the description keeps its stored title, struck through, until the chip leaves the text.

**Sort and grouping.** Sorted by "Created · newest/oldest", "Name · A → Z/Z → A" or "Due · soonest" (tasks without a date last); subtasks follow the same order. Grouping is a choice of None, Category or Due date. Only the List view is available.

**Sidebar.** The "View" section holds "Show completed" — a display preference, not a filter: off, it hides completed tasks and subtasks, it doesn't count toward the active-filter badge, and resetting filters leaves it alone. The filters are lists for category (see [Categories](#categories)), priority, tags and due date (the same groups as the grouping below), each with "All" and a count per row. They look at top-level tasks; subtasks come along under them. Within a list a task matches any selected row, across lists it has to match each list that has one; "All" clears a list, and a "Reset filters" button appears once search and filters leave nothing to show.

**Grouped by category.** Tasks sit under collapsible category headers; an "Uncategorized" section collects tasks without a category (including those whose category is in the Trash). It is not a category and can't be deleted. Empty groups are left out.

**Grouped by due date.** Overdue, Today, This week (to the last day of the week in the app's language), Later and No date; with "Show completed" on, every completed task sits under "Completed" at the end, whatever its date — a completed task is never overdue. Empty groups are left out.

**Renaming and subtasks in the row.** "Rename" in the menu renames a task in its row, starting from the stored title. Enter saves, Escape cancels. The row's "+" (and "Add Subtask" in the menu) creates a subtask and names it in place; Escape, or leaving it without a name, puts it in the Trash with Undo.

**Context menu.** Right-click a task to Mark as Completed/Active, Add Subtask, Link Entry, Rename or Delete.

**Trash integration.** Deleted tasks go to the Trash, where they can be restored or removed for good. A task deleted with its subtasks is one item there, its entry links staying with it. A subtask deleted on its own earlier is a separate item, and deleting its parent for good takes it along.

## Images

"Images" in the left rail, next to Categories and Tags, is the vault's place for pictures: it shows every picture added here and every picture a text, a field, a canvas or a block default shows — the picture is its own icon. Drawings, their rendered pictures (also the ones left behind while painting) and canvas and sigil backgrounds are not pictures of their own and stay out, as does a file nothing shows any more; Settings → Storage cleans those up. **Add images** opens a dialog to drop files from the disk on (or click to choose them); each is prepared like any inserted image (limits, photo as JPEG) and named there, starting with the file's name, and tags can be given to all at once. Files dropped onto the view open the same dialog. A file taken in from the disk — here, in the picture picker or dropped onto a canvas — that is already in "Images" (the same picture) stays one picture: it keeps its name and gains the new tags, and comes back if it was in the Trash — as a picture taken in anew, not put back into the texts it was taken out of. Importing an `.emerald` file does the same for the pictures it brings (see [Emerald files](#emerald-format)). The add dialog shows such a picture under the name it has, the Trash included, and renames it only when that name is typed over. A click on a picture edits its name, tags and note and lists where it is used — entries, templates, block defaults, each a click away. A right-click offers editing and deleting. As a [collection](#collections) it shows the pictures as cards or as a list with a small picture, sorted by name or by when they were added, searched by name and note and filtered by tag. Deleting moves a picture to the Trash, gone from the grid until it is restored. Where it is still shown in texts or image fields of entries and templates, it asks first — from the dialog and from the menu alike, looking at the places at that moment — and takes it out there too; restoring it, by Undo or from the Trash, puts it back into every text that has not changed since. A picture used nowhere is deleted without a question, with Undo. Deleting it in the Trash for good removes its file too, unless something still uses it. The global search finds pictures by name and note and opens them here. Pictures can be dragged out of a tile onto whatever takes them, such as a canvas.

**Canvas and Altar.** The block **Canvas** ("Add block") arranges pictures, shapes, text, symbols and drawings freely on an artboard, with the canvas editor's tools: handles, guides, groups, the element list, a background and undo. The picture button in its tool column opens the picture picker: pictures from "Images" or from the disk land in the middle of the canvas. The block **Altar** is the same canvas with "Images" below it while editing, to search, filter by a tag and drag from (see [Altars](#altars)). Files dropped on either from the disk go into "Images" under their file name and onto the canvas where they were let go. In the sidebar a block's settings choose what it offers ("Images" below, shapes, text, symbols, drawing); switched off, nothing new of that kind is added, and what is on the canvas stays. Read mode shows the canvas as it is, an export its picture, made when editing ends. Taking a picture out of "Images" takes it off every canvas too.

**Painting.** The block **Painting** ("Add block") is a drawing of its own, in the canvas's colours, with the full paint mode: a pen that follows the pressure of a stylus (with a mouse or finger the speed shapes the line), line, ellipse and rectangle (Shift for 15° steps, circles and squares), an eraser, the canvas's colours or any other and the brush size right in the bar, polygons and stars with 3–12 corners or points, shapes outlined or filled (Alt draws a shape from its middle), a paint bucket whose fill becomes a smooth vector area with its holes, a grid with the page's middle lines that shapes, lines and moves can snap to, drawing in symmetry (mirrored, four quarters, or radial with 3–16 rays, with the axes shown), a picker that takes a colour from the drawing (or Alt with the pen or the bucket), brush size, layers in a panel beside the drawing that can stay open, each with a picture of what it holds, that can be added, hidden, locked, dragged into another order, renamed, copied, merged down, given an opacity and removed, undo/redo and clear. Strokes can be selected with a rectangle or a lasso (a freehand stroke reaching out of it is cut at its edge, so only the part inside is taken; lines, shapes and fills count when they lie wholly inside) or a click and then moved, scaled, turned, copied, pasted, duplicated or deleted; the move tool shifts a whole layer. Pinch or ⌘ with the wheel zooms into the drawing, Space or the middle button pans, ⌘0 shows it whole again. Keys while drawing: ⌘Z/Ctrl+Z, with Shift to redo, V, Q, M, P, L, O, R, G, S, B, E and I for the tools, `[` and `]` for the size, ⌘A, ⌘C, ⌘X, ⌘V, ⌘D, Delete and the arrows for the selected strokes. The strokes are kept as lines, not pixels, and an image of the drawing is saved for reading, cards and exports. A drawing from before keeps its picture as the first layer, so drawing on it and erasing from it work as before. It is saved as it is painted; read mode, the card's export and a printout show the picture.

## Collections

Everything that is not an entry is a **collection**: Tasks (see [Tasks](#tasks)), Tags, Categories, Images, Templates, Blocks, the Lexicon's languages and Symbols, each with its own button in the rail. They all look and work alike: a search beside the title, and in the right sidebar the view (list or cards, plus a timeline for templates, blocks, languages and symbols), the sort (name, date, "most used" where there is something to count, "Custom order" for categories) and, where it fits, a filter — tags for Images and Templates, where a tag is used for Tags, the dashboards for Categories. View and sort are kept per vault across a restart; search and filter last for the session, as on a dashboard. A click opens an item's editor — a page for templates, blocks and languages, a dialog for categories, pictures and symbols — and a right-click offers the rest. The rail's plus creates in every collection except Symbols: for Categories, Tags and Images it opens the view with its own dialog or row for a new one.

## Symbols

"Symbols" in the rail, above Images, shows the symbols of your own that the canvas editor's library keeps under "My symbols" (see [Altars](#altars)): each drawn as it looks, with its name and the day it was saved. A click opens it large to rename; an empty name shows it as "My symbol". Deleting removes it at once, with Undo — symbols have no Trash, and what is already placed on a canvas stays. New symbols are made on a canvas with "Save as symbol", so this view has no "New" button.

## Categories

One list of categories serves every entry and the tasks, and the Categories view in the left rail — next to Tags — is the one place it is managed, as a [collection](#collections). Dashboards and Tasks only *assign* a category to an entry and group their lists by it; none of them can create, rename or delete one.

A fresh vault starts with the built-in **Journal**, **Sigils** and **Altars** plus five ordinary categories in the app's language, in this order: Journal, Dream Journal, Sigils, Altars, Ritual, Bindrunes, Deities, Crystals. Each starts its new entries with a simple template of its own, an ordinary template that can be changed, renamed or deleted:

- Journal: moon phase, text.
- Dream Journal: moon phase, then the fields Dream, Feeling/Mood, Interpretation.
- Sigils: a sigil (calculator, drawing, charge), text for notes.
- Altars: an altar, text for notes.
- Ritual: moon phase, then the fields Intention, Materials (checklist), Procedure, Outcome.
- Bindrunes: a bindrune, text for notes.
- Deities: the fields Image, Pantheon/Tradition, Domains, Symbols and offerings, then text.
- Crystals: the fields Image, Colour, Effect, Element/Chakra, then text.

Each row or card shows the category's emoji, its name, its start template if it has one, and how many entries and tasks use it (two columns, each with its icon). Only live entries count, not the Trash. The filter shows the categories a dashboard filters by.

From here you can:

- **Add** a category with the header button: a dialog takes the emoji, the name and the start template, Enter or Save saves. A name already in use is refused with a message under the field; the name of a category in the Trash brings that one back instead (with the emoji you picked), together with its entries.
- **Edit** with a click on the category (or Edit in its right-click menu): the same dialog, with the name, the emoji, the start template — the vault's default template first, then every template with its icon — and which dashboards show the category: those whose filter ticks it, and those without a category filter, which show every category. Which dashboards those are is changed in the dashboards' settings. Save applies it everywhere at once, Cancel changes nothing. Renaming to the name of a category in the Trash merges that one in — its entries come along, and the dashboards show the survivor.
- **Delete** without a question, undoable from the toast. A deleted category goes to the Trash; its entries keep pointing at it and appear under "Uncategorized" until it is restored (bringing them back) or deleted for good (leaving them uncategorized). If another category took its name meanwhile, restoring merges the two into the one with the name.
- **Reorder** by dragging a row by its grip, in the list under the sort "Custom order" without a search or filter on. This order is used everywhere — group headers, filter rows, the category picker — and is saved immediately; the other sorts only change this view.

**Journal**, **Sigils** and **Altars** are the built-ins: they can't be renamed or deleted, since their names come from the app's translations; their dialog only changes the start template. A new entry in Journal starts with a moon phase block and a text; one in Sigils or Altars with a sigil block or an altar, and a text for notes. They can still be dragged. Everything else is an ordinary category. New categories go to the end of the list, and are in no dashboard until a dashboard's settings tick them — their entries are found through All entries and the search. A category created in a dashboard's settings is ticked there at once.

**In the modules.** A new entry starts in the first category of its module; the category row of the properties panel (or the task row) changes it, and "Uncategorized" — the first entry of every category picker — removes it. An entry without a category, or with one no module shows, is found through All entries and the search. A category that nothing in a module uses doesn't appear there.

- **Grouping.** The Grouping toggle groups a list by category, independent of the sort order. Each group collapses and expands, and its header has a "+" that creates a new item directly in that category. Empty groups are left out; "Uncategorized" comes last.
- **Filter.** The filter panel lists only the categories that module actually uses — emoji, name and a count of matching items — with an "All" row on top that clears the selection, and an "Uncategorized" row whenever an item has no category (or its category is in the Trash), staying visible while it is selected.

A category found through the global search opens this view and briefly highlights its row.

## Lexicon

The Lexicon is where you keep **languages** — Enochian, runes, a tongue of your own — and translate with them. Everything it knows comes from your own vault.

**Languages.** The rail's Lexicon button opens the list of your languages as a [collection](#collections) — icon, name, and how many words and characters each holds — with the usual search, view (List / Cards / Timeline) and sort (date, name, most words) in the right sidebar. A row's context menu offers Open in new tab, Duplicate (copying the alphabet and every word) and Delete; deleting moves the language to the Trash with an undo toast, its words travelling with it both ways.

**A language's page.** Clicking a language opens it to read, like an entry: a breadcrumb back to the list, its name as the title, the date of the last change top right, and two sections.

- **Words** — a table of Term, Translation, Pronunciation and Note, with a search field that filters it.
- **Alphabet** — pairs of characters: yours on the left, the language's on the right. Several letters are allowed on either side ("th" → "ᚦ"), and the longest match wins.

The right sidebar shows "Edit" and the properties: the icon and how many words and characters the language holds.

**Editing a language** works like editing an entry: "Edit" turns the name and both tables into fields, the header says "editing…", the tab shows its dot, and the sidebar holds Done, Delete and Cancel. "+ Word" adds a row and puts the cursor in it, "+ Character" adds a pair, the × removes a row. Nothing is saved until Done; Cancel puts everything back as it was, including words added or removed. A word left completely empty and an empty character pair are dropped on Done. The icon (emoji or image) is chosen from the same icon row as an entry's. Leaving with changes any other way asks first — save, discard or keep editing; switching to another tab keeps the edit. "New language" opens straight into editing, and Cancel there moves the new language to the Trash, with Undo.

**Translating.** Under the language list sits the **Translate** section: your text on the left, the translation on the right, updating as you type. Above it you pick the language, swap the direction (into the language or out of it), and choose what it translates from:

- **Words** — the vocabulary only. An unknown word stays as it is, dotted and underlined, with "Not in the lexicon" on hover.
- **Characters** — the alphabet only, character by character.
- **Words, then characters** (the default) — every word is looked up first; only what the vocabulary doesn't know is transliterated.

Multi-word entries match as a phrase ("I am" → ZIRDO), capitalisation carries over (a sentence start stays capitalised, an all-caps word stays all-caps), and punctuation and line breaks stay where they were. A line under the result counts the words and how many were unknown; a Copy button copies the translation.

**Search.** The global search finds languages and single words — see [Search](#search).

**Backups.** Languages and their words travel in `.vault.emerald` backups under their own "Lexicon" choice, on export and import.

## Trash

Deleting an entry (an altar too), task or picture moves it to the Trash rather than removing it. Trashed items are kept for a period set per vault (Settings → Storage — 7/14/30/60/90 days or never; 30 by default) and purged when the vault opens once that period has passed — categories too, whose entries are then left without one. The Trash's "time left" note names that period, or is left out when purging is off.

From the Trash view you can:

- **Restore** an item to its original section, with the button on its row or from its right-click menu.
- **Delete permanently** from the right-click menu, after a confirmation in the row.
- Select several items by clicking them, then restore or delete the selection from the sidebar's action bar, where "Select all" sits too.
- Empty the entire Trash at once (with confirmation).

Dashboards, tags, categories, your own blocks, templates and the Lexicon's languages also go to the Trash and can be restored; a language brings its words back with it, and deleted for good takes them along. Grouped, the Trash shows "Entries" first — every entry together, sub-grouped by category, those without one under "Uncategorized" — then "Dashboards", then the rest. Only the latest deletion can be undone from the toast — a new one replaces the previous Undo; older items are restored from the Trash.

## Vaults

A vault is a **folder** you choose, holding its own database and its own images, encrypted unless you chose otherwise when creating it — see [Vault Layout](architecture/storage.md#vault-layout) for the on-disk layout and [Vault Encryption](#vault-encryption) for the password. Because nothing inside it refers to a location, a vault folder can be copied to another machine and opened there. A vault can carry its own icon — any emoji, shown on its tile on the start page; without one, the tile shows the plain vault glyph.

**The start page.** Emerald normally opens the vault that was open last, straight away; with a single vault you never see a choice. The start page (the vault picker) is a view of its own in the same window, at the window's own size: it shows only the start page — the open vault's pages stay out of sight while you choose — and once you choose a vault the loading screen covers the switch.

- It comes up by itself when there is no vault (a new installation, or after the last one was removed), when the last vault cannot be opened — it then says so above the list — and when you cancel the password question on start.
- By hand it opens from the menu: **Emerald → Switch Vault…**, in the macOS menu bar or behind the three-line button in the title bar on Windows and Linux, or from the start page button at the very bottom of the left rail (below Settings). Open edits are settled first, as for any switch: save, discard or keep editing.
- The open vault's name with a chevron at the top left of the page, as in an open entry, Escape, or clicking the open vault's row returns to it without switching. With no vault open there is no way back, only a choice.

**Vaults of other versions.** A vault made by an earlier version of Emerald — one from before the fresh start of the database in this version — is not opened: the start page says it comes from an older version and that a converter will follow, and the vault stays exactly as it was. A vault made by a newer version is refused the same way, with a hint to update. Vault records of an installation from before per-vault folders are not listed.

The start page is one page without tabs. On the left the name, the tagline, links to the website, GitHub, Patreon and Discord, and at the bottom the version and the author; its edge to the page can be dragged, as the entry list's can. Beside it, each under a heading with its icon: **Vaults**, a tile for every vault, and below it two columns: on the left, stacked, **Sync** (a placeholder, see [Sync](#sync)) and **Store** (a placeholder: a store for discovering and sharing templates, blocks, themes and entry packs comes in v0.3.0; nothing to act on, no network access), on the right **Appearance** (the [theme](#theming) as small pictures, custom themes included), then the **Automatic backup** of the ticked vaults (see [Vault Backup](#vault-backup-vaultemerald)). At the bottom of the page the [language](#language) on the left, the [updates](#updates) on the right. **Emerald → About Emerald App** opens it.

- Each tile is a vault, with "only here" under its name. Clicking a tile opens that vault; the open vault's tile is tinted and marked open. Opening a locked vault asks for its password first, in the picker; cancelling leaves you there. The folder shows when you point at a row.
- **New Vault** (the last tile) creates an empty one. Give it a name and optionally an icon; the row that opens shows live where it will land — by default `Documents/Emerald Vaults/{name}`, with a folder picker to choose elsewhere and a reset button. The target folder has to be empty: sharing it with unrelated files would make deleting them ambiguous later. Opening the new vault asks whether to encrypt it, and if so for its password.
- **Open vault** (at the top right of the section) adds a vault that already exists on disk: pick its `emerald.db` file (not the folder — a folder dialog can't show whether one is there), and it joins the list under its folder's name. This is how you take over a vault from another machine or re-add one you removed.
- **Edit** and **Delete** appear in a tile's corner when you point at it. Edit works in the tile itself; Delete opens as a row in its place. Edit changes name and icon together. Delete asks for confirmation and offers **"Delete the files as well"** (off by default). It removes the vault's own files — database, its journal, images, the key file, and an empty `backups/` or `export/` — but leaves anything else (an export, a stray system file) and with it the folder; the picker then says so, making clear the database is gone either way. A folder that stayed can't host a *new* vault until it is emptied. Any vault can be deleted, including the active one (Emerald switches to another) and the last one (the picker then has nothing to go back to).
- A vault whose folder moved or is on a disconnected drive is marked **Folder not found** and can't be switched to; a folder button lets you point it at the new location (again via its `emerald.db`). Emerald deliberately doesn't recreate a missing folder — SQLite would put a fresh, empty database in it, and the vault would come back looking empty instead of telling you something is wrong.
- A vault Emerald is not *allowed* to read is marked **No access** and gets no relocate button — the folder is where you left it. On macOS this is what `~/Documents`, `~/Desktop` and iCloud folders look like until you grant access in System Settings › Privacy & Security; picking the `.db` file in the open dialog does not grant it.
- A vault in iCloud Drive, Dropbox or OneDrive works, but SQLite in a synchronised folder can be damaged if the sync client touches the file mid-write.

New vaults are not switched to automatically — except while no vault is open, where the new one is opened right away. Importing a `.vault.emerald` backup in Add Vault mode also creates a vault, filled from the backup — see [Vault Backup](#vault-backup-vaultemerald).

### Sync

Sync between devices comes in v0.3.0, rebuilt from the ground up. Until then every vault stays on the device it is on; Settings → Sync and the start page's **Sync** section say so and offer nothing to set.

## Vault Encryption

An encrypted vault's entries, images, drafts and backups are unreadable without the vault's password. Someone who gets hold of the vault folder — a lost laptop, a cloud folder, a copied backup drive — sees nothing of your practice. Settings are the one thing left readable — the vault's `settings.json` (fonts, limits, rules) and the installation's `device.json` (language, theme, custom themes); they hold no content.

**A new vault** asks first whether to encrypt it: the switch **Encrypt vault** is on by default. Left on, it asks for a password (entered twice; any length, only an empty one is refused — how strong it is, is your choice) and then shows the **recovery key**. The recovery key is the only way back in if the password is forgotten. It is shown once; write it down or keep it in a password manager — not inside the vault itself — and tick the box that says it is stored before continuing. Switched off, the dialog says that entries, images and backups will lie readable on the disk, and the vault is created without a password: it opens without a question, and its automatic backups are as readable as it is.

**Encrypting later.** An unencrypted vault can be encrypted at any time in Settings → Security (see below). The other way is closed: an encrypted vault stays encrypted, there is no way to decrypt it.

**A vault that was encrypted and is not any more.** Emerald remembers, outside the vault folder, which vaults in its list it has known as encrypted. If one of them turns up without its key file and with an unencrypted database — or none —, someone may have swapped it: Emerald does not open it, asks no password, does not offer to create a new vault there and makes no automatic backup of it, and says the vault may have been tampered with. Nothing in the folder is changed or deleted. The protection starts the first time Emerald sees the vault encrypted; a folder that is newly added to the list — or removed and added again, which resets it — is unprotected until then. Should Emerald be unable to read its own list, it says so and opens no vault without a key file — and creates no new one — until the list is repaired or removed.

**Unlocking.** Opening or switching to an encrypted vault asks for its password. Leaving a vault locks it. If you forgot the password, **Forgot your password?** takes the recovery key and a new password, and gives you a new recovery key; the old one stops working.

**Remember on this device** (a switch in the password dialog and in Settings → Security) keeps the vault's key in the operating system's keychain, so the vault opens without a password on this computer. The files in the vault folder stay encrypted either way. The switch is missing where the system has no keychain.

**Settings → Security** shows, for an unencrypted vault, only **Encrypt vault**: a new password, entered twice. Everything in the vault is encrypted under a new key, with a progress bar as for a password change, open tabs close, and you get the recovery key. This cannot be undone. Backups the vault made before stay unencrypted, which the page says; delete them if no one should read them.

For an encrypted vault it covers three things:

- **Remember on this device** — on or off.
- **Lock now** — closes the vault and asks for the password again, even if it is remembered. While the password is asked, no content stays on screen.
- **Change password** — enter the current password and a new one. The vault is re-encrypted under a new key and you get a new recovery key. Depending on its size this takes a moment; a progress bar shows how far it is, and if the volume does not have enough free space for the copy, Emerald says how much is needed and how much is free before it writes anything. An interruption — a crash, a power cut — leaves the vault usable and finishes or discards the work on the next start. Open tabs close, and the window stays open until the new recovery key is confirmed. Backups made earlier still open with the password they were made with.

**What encryption does not do.**

- While a vault is unlocked, its content is in the computer's memory. Encryption protects a vault at rest, not a running session.
- Files that already left the vault stay as they are: backups made before the vault was encrypted, Markdown, PDF, HTML and unprotected `.emerald` exports, and old versions kept by a cloud service. Deleted files can sometimes be recovered from an SSD — only an encrypted disk (BitLocker, FileVault) closes that gap.
- The password cannot be recovered. Without the password and the recovery key, the vault is gone.

## Export and Import

Export and Import are two buttons in the title bar, on every platform. **Export** opens the export menu; **Import** opens the import window.

### The export menu

One dialog for every export. On top it asks **what** — the **scope** — and **how much to decide** — the **level**:

- **This entry** — the entry on screen (only offered while one is open; on a template's page it reads **This template** and writes `.emerald` only).
- **Collection** — several entries in one file. Under **Normal** they are what a dashboard shows, created within a period: last 7 days, last 30 days, this month, or all. Under **Advanced** they come either from a dashboard or from an own filter of categories and tags that works exactly like a dashboard's filter, and the period can be a custom from–to range; a list shows the entries, each can be ticked off.
- **Whole database** — the vault's content as a `.vault.emerald` (see [Vault Backup](#vault-backup-vaultemerald)).

The period counts from the day an entry was created; a custom period chosen under Advanced stays in force under Normal (a note says so) until another one is picked. **Include linked entries** adds the entries the chosen ones link to (not those in the Trash, never one ticked off the collection).

| Setting | Normal | Advanced |
|---|---|---|
| Linked entries | only the directly linked | direct only, or all (also what the linked ones link to); a list to tick them off |
| Order | oldest first | oldest or newest first |
| Pictures (PDF, HTML, `.emerald`) | balanced | original, balanced, strong, or left out — optionally a level of their own for the linked entries |
| Custom blocks (`.emerald`) | along | along or not |
| Font and size (PDF, HTML) | the vault's editor font and text size (Settings → General) | one of the app's eight fonts, or one installed on this computer; 14–22 px |
| Properties, date, emoji (PDF, HTML) | all shown | each switched off on its own: the category and tags in an entry's head, and the category in the HTML toolbar's title line (the blocks' field rows stay, they are content); the date in an entry's head, and in HTML under its title in the sidebar and in the range under the sidebar's title; the entry's emoji in the head, the sidebar and the references |
| Whole database | everything except the Trash | entries by category, tasks, tags, lexicon, settings, the Trash, a period |

The formats are PDF, HTML, Markdown and `.emerald`; the whole database is always a `.vault.emerald`. A `.emerald` or `.vault.emerald` gets a **protection**: the vault's password (opens with the vault's password or recovery key), an own password (any but an empty one, typed twice), or none. An unencrypted vault has no password to lend: its menu offers an own password or none, and none is the default there. The menu remembers every choice for the next time — dashboard, filter and database contents per vault — except a password and "none", which has to be picked again each time. Every export's save dialog — and that of a canvas picture or a template's **Export as Emerald…** — opens in the vault's own **`export/` folder** (created on the first export); any other place can be picked there. PDF, Markdown, HTML and unprotected `.emerald` files in it are readable without the password, like anywhere else. For a vault outside the allowed storage locations (see [`security.md`](security.md)) the dialog just suggests a filename. Cancelling the save dialog leaves the menu open.

> **Exports show an entry the way read mode does.** Markdown, PDF and HTML render each block on its own: hidden blocks are left out, field blocks list only the fields read mode shows (label and value), block titles appear as headings where read mode shows them, and a sigil exports each part it shows under a heading: its intention and letters, its drawing (in Markdown a placeholder) and its charge. While a sigil is charged and its reveal date not reached, calculator and drawing are left out of PDF and Markdown; the HTML file holds them covered — "Hidden until …" with an **Uncover** switch, as read mode shows the cover — and hiding them stays the user's own discipline (they are readable in the file's source). A part switched off is left out of all three. A `.emerald` or `.vault.emerald` file carries the sigil whole, still concealed. Import is unaffected.

### The import window

The export menu's counterpart, one window for every import. The title bar's **Import** opens it; so does dragging a file into the app window — anywhere, as long as no other dialog is open and the start page is not showing. It takes the files its open dialog offers: Emerald (`.emerald`, `.vault.emerald`) and Markdown (`.md`); a file of another kind dropped on the open window is refused with a notice, and of several dropped files the first one it takes is used (a note says which).

A file is dropped on the window's zone or chosen with a click; **Other file…** replaces it. The window then says what it is — **one entry**, **several entries**, a **template** or several, **entries and templates**, a **database export**, a **raw backup** or a **Markdown file** — and what it holds; for an Emerald file also the day it was made and whether it is **encrypted**. A password is asked for only when the file needs one; cancelling it leaves the window as it was.

| File | Normal | Advanced |
|---|---|---|
| Entries and templates (`.emerald`) | everything in the file; entries and templates already in the vault are named and created as copies | a list to tick items off; a destination for entries without a category (none, a dashboard — its first category and start tag — or a category); entries and templates already here skipped or created as copies |
| Database export or raw backup (`.vault.emerald`) | new vault (name and folder), merge, or replace — replacing with a red warning | adds the content to apply (entries by category, tasks, tags, lexicon) and, when merging, the settings groups to take over |
| Markdown | the destination dashboard, when the file names no category | a dashboard, a category or none |

An entry counts as **already in the vault** (the Trash does not count) when it has the same ID (a file of this vault) or the same title and creation date (an entry imported before); a template when it has the same ID or name. The window remembers the level, the merge or new-vault choice, the handling of existing entries and — per vault — the destination; **replace** is never remembered and has to be chosen each time.

### PDF Export

A native save dialog asks for the destination and the PDF is written directly — no preview and no print dialog. It is rendered by the app's own webview, so emoji come out as proper colour glyphs. The suggested filename is `<Title>_YYYY-MM-DD.pdf`; a collection of several entries is `Emerald_<Dashboard>_<from>_<to>.pdf` (`Export` for an own filter, no dates for "all"). The page is A4 on every system. Several entries go into one PDF, one after another, each starting on a new page. Images are embedded at the chosen level (or left out); internal link chips appear as styled text. Title and text are set in the chosen font and size, labels and dates in Inter; both are embedded in the PDF — an installed font as well —, so it looks the same everywhere. The page looks like the app: Parchment's colours on white paper, the entry's icon and category with its date above the title, the tags as chips in their colours, field rows with the name on the left and the value on the right, a sigil's parts under small headings, tables, sections and block pictures in rounded frames. A footer names the document and counts the pages ("Emerald · Page 1 of 3") where the system's webview draws page footers (verified on Windows; a webview that draws none leaves the pages without). Dates follow the app language. Background colours — link chips, tags, boxes — are kept in the PDF, on macOS and Windows. An altar or canvas that has not kept its picture yet (made before pictures were kept, or not edited since) is drawn for the export, in PDF and HTML.

### HTML Export

Saves one self-contained `.html` file that opens in any browser, also offline: pictures (at the chosen level) and an app font are embedded, and nothing is fetched from the network. The suggested filename follows the PDF's. It looks like the app — light in Parchment's colours, dark in Noctis's (following the system until switched, the switch in the toolbar), with the entry laid out as in the PDF — and has Print and an outline of the open entry's headings on wide windows. Without a `#` link it opens on the first entry of its sidebar. With several entries a sidebar lists them under the name of the dashboard they came from ("Export" for an own filter), with their number and the days from the first to the last, grouped by category, in the app's order of categories (entries without one last), sorted by date — the sort button flips it — with a search over titles and text that counts and highlights the hits (`/` jumps into it). A covered part (a loaded sigil's calculator and drawing) shows its cover and an **Uncover** switch, which turns into **Cover**; the search skips it while it is covered, and Print prints it as it is on screen: covered as a cover without the switch, uncovered as its content alone. A link chip to an entry in the same file jumps there; one to an entry outside is shown dashed. Under each entry, **Links to** and **Linked from** list the entries of the file it links to and that link to it. A font installed on this computer is not embedded but named; on a computer without it a serif font takes over — the menu says so under Advanced when one is chosen for HTML.

### Markdown Export

Saves a `.md` file: the `# Title`, a header with date, category and tags, then `---` and the entry body; several entries follow one another in the same file. Images are left out; a block image (the sigil drawing, an image field) leaves its label as a placeholder, `*[Label]*`. Internal link chips become `[[Title]]` wiki links — an entry's links live in its body.

### Emerald Format

The Emerald format (`.emerald`) carries entries and templates from one vault to another, without loss — and, as a `.vault.emerald`, a whole vault's content (see [Vault Backup](#vault-backup-vaultemerald)). A file holds the entries and templates with the pictures and icons as files of their own, compressed where that helps; it can hold one or several entries and templates. It can be left unprotected, protected with a password of its own (any but an empty one), or — from an encrypted vault — protected with the vault's password — then it opens with the password or recovery key the vault had at export, and without asking while that vault is unlocked. The export menu writes it (see [The export menu](#the-export-menu)); a template's right-click menu in Templates has **Export as Emerald…**, unprotected. The import window reads any of them (see [The import window](#the-import-window)); for a protected file it asks for the password (or the vault's recovery key) first, and a wrong one says so. An imported entry opens in "All entries", or in the dashboard chosen for entries without a category.

**What travels.** Per entry: title, creation date, its blocks as stored (hidden blocks flagged, concealed sigils concealed — they can be revealed over there as usual), category with its emoji, tags by name, icon and cover. Per template: name, the title new entries get, icon, tags and blocks. Every picture and icon these use travels along as a file. Links name their target's title too, so the import can find it in the other vault. Every picture that is in "Images" also brings its name, note and tags (by name, without their colour); a picture left out has no details.

**Entries.** On import, a built-in or starter category (Journal, Dream Journal, Sigils …) is recognised as itself, even when it was renamed or the file comes from an app in another language; any other category is found by the name it had at export, or created — one of that name in the Trash comes back. Tags are found by name or added; if the vault doesn't create tags inline, a tag it doesn't have is left off. Pictures and icons are stored in the vault's folders as they are, without the vault's image limits. Links between entries of the same file point at the new entries; a link to an entry outside the file is found by its id, then by its title, and otherwise becomes plain text. An entry keeps the file's creation date as both creation and "last changed" date, so it lands at its place in the timeline — provided it is a readable date with a four-digit year; otherwise it is created now. A picture left out on export (see below) shows as a grey placeholder picture. The first imported entry opens in "All entries", or in the dashboard chosen for entries without a category; a category the import created is in no dashboard's filter yet, so its entries show in All entries until a dashboard ticks it (see [All Entries and Dashboards](#all-entries-and-dashboards)). Importing the same file twice gives two copies — unless Advanced skips the entries already in the vault; a link to a skipped entry then points at the one already there. **Pictures.** The pictures of the entries and templates the import creates (and of the custom blocks it adds) arrive in "Images" with their name, note and tags. A tag is found by name — an existing one keeps its colour, a new one gets a random colour, and with tags not created inline only existing ones are matched. A picture already in "Images" keeps its name and note unless they are empty, gains the tags and comes back from the Trash. If a step fails, the entries and templates created so far are removed again; a category or tag it added stays, and so do picture details already written.

**Your own blocks.** An entry carries its copies of Blocks-view blocks in its content, complete and usable. The blocks they were made from travel along too, with their prefilled pictures, and appear in the other vault's Blocks view; one that vault already has stays as it is there.

**Templates** export from their page or the templates list's context menu. Which category starts with a template, and whether it is the default template, never travels: that is this vault's decision.

**Versions.** Files are version 8 of the format. A `.emerald` file of an earlier version is not imported — a notice says it comes from an older version and that a converter will follow — and one of a newer version asks for an update; nothing is changed either way.

**Limits.** A file of entries is refused, with nothing changed, if it is larger than 2 GB, has more than 5,000 parts or more than 1,000 entries and templates, a single picture above 64 MB, or anything inside that is not the manifest, a picture or an icon.

### Import from Markdown

Reads a Markdown file exported by Emerald (or with the same structure). The `# Title` line becomes the title, key-value lines before `---` are metadata (unknown keys are ignored), and the body below is converted to rich text. A Markdown import has no creation date and is created now. Header fields of earlier versions (an entry's status, end date and version, a journal entry's paradigm, banishing, meditation and linked operations or articles) count as unknown keys.

**Destination.** A file whose header names a category lands in it (found or created by name) and opens in "All entries". One without goes where the import window's destination says (see [The import window](#the-import-window)): under Normal a dashboard, under Advanced also a category or none. In a dashboard the entry starts in the dashboard's first category, gets the first tag of its tag filter besides the file's own tags, and opens there; with a category or none it opens in "All entries". Closing the window imports nothing. `.emerald` entries keep their category — a starter category by its fixed ID, any other by name; one without goes where Advanced's destination says (under Normal: no category).

### Vault Backup (`.vault.emerald`)

The whole vault can be backed up and restored as one self-contained file (`.vault.emerald`), separate from per-entry exports. There are two kinds: the **export** of a vault's content, made by hand, and the **raw backup** the automatic backup writes. Both are imported the same way, through the import window.

**Export.** **Export → Whole database** in the title bar exports the vault's content. Under **Normal** everything goes except the Trash; **Advanced** offers the choices below.

- "Entries by category" picks the entries: one box per category, and "Uncategorized" (entries without a category, and those whose category is in the Trash). What a chosen entry needs travels with it — its category, its pictures. A "What to include" row adds Tasks, Tags, Lexicon and Settings. Templates, your own blocks and the dashboards travel whenever entries do.
- The Settings chip (on by default) exports the vault's settings — fonts, sizes, trash retention, sidebar, emoji defaults, image limits, tag rule — independently of the content chips. Language and theme belong to the installation and are not part of it; custom themes a backup still carries join this installation's list when it is imported.
- Optional from/to dates restrict entries to those created in that window, counted in whole local days as in a collection; a range entered backwards is read the right way round (tags, categories, blocks, templates, languages and settings are not date-filtered).
- Trashed items are left out unless **Include deleted** is ticked — tags included, since trashed entries carry their ids.
- Images and icons referenced by exported entries travel in the file, as they are.
- A backup is **encrypted** with the vault's password by default — or with an own password, or not at all, as chosen in the export menu. An unencrypted vault's backup is unprotected unless an own password is chosen. With the vault's password it opens with the password the vault had when it was made — also on another computer, and also after the password is changed later: a backup is tied to the password it was made with, not to the current one.
- The file is named `emerald-backup-YYYY-MM-DD.vault.emerald`. The save dialog opens in the vault's own **`export/` folder**, like every export, so it travels with the vault folder — deleting the vault's files leaves a non-empty `export/` standing. Any other location can be picked; for a vault outside the allowed storage locations (see [`security.md`](security.md)) the dialog just suggests a filename. Cancelling the dialog closes nothing.

**Import.**

- The **import window** opens either kind; a file of entries goes its own way (see [Emerald Format](#emerald-format)). A file chosen in the window's dialog or dragged into it is read wherever it lies — a backup on another drive or a USB stick comes in without being copied first (see [`security.md`](security.md#the-file-chosen-for-the-import)).
- Choosing a backup first opens it. If it belongs to a vault that is unlocked right now, that is automatic. Otherwise Emerald asks for the password the backup was made with, or its recovery key from that time, and asks again after a wrong answer.
- **Only backups of this version are restored** (format 8). A backup of an earlier version is refused with a notice that a converter will follow; one of a newer version asks for an update. Nothing is changed either way. `.emeralddb` files of earlier versions are not read at all.
- A dialog shows the day of the backup and counts its contents. The same choices pick what to apply: one box per category the file holds entries of, with their number, "Uncategorized", then Tasks, Tags and Lexicon. Replace replaces only the entries of the categories the file brings.
- Three modes, from least to most invasive: **Add Vault** (into a new vault, then switch to it — the default, since it can't touch existing data), **Merge** (imported entries and tasks are added as copies under new ids, so nothing existing is overwritten; categories and tags are matched to the vault's own), and **Replace** (overwrite the selected content in the current vault, with a warning).
- Add Vault asks for the new vault's name **and folder**, with the same folder row as creating a vault (default `Documents/Emerald Vaults/{name}`). The folder is checked before anything is touched: it must be empty or not exist yet, must not hold a vault, and must be readable. The new vault then asks for its own password; cancelling that cancels the import and removes the empty vault again — the folder too, but only if the import created it and it is still empty; a folder that existed before stays, without the subfolders and settings file the import added.
- A failed import — a corrupt file, a crash partway — leaves the vault exactly as it was: every mode fills a hidden copy of the database and swaps it in only once the import succeeded. The dialog then says what went wrong; another attempt starts with opening the file again.
- If the file carries settings, Add Vault and Replace apply them; Merge lists them as checkboxes (appearance, trash, sidebar, emoji, images, tag rule, automatic formatting, journal, templates) so only the ticked groups come in.
- No import touches the vault's `backups/` or `export/` folder.

**Automatic backup.** It is set on the [start page](#vaults), once for all vaults.

- Off by default: a vault is backed up when its box is ticked. As long as Emerald runs, every ticked vault is backed up on a schedule — whichever vault is open, also a locked one, also while only the start page is shown: **daily**, **weekly** on a chosen weekday, or **monthly** on the 1st. A backup that was due while the app was closed is made shortly after the next start, and a newly ticked vault gets its first one right away.
- **Also back up while Emerald is closed** (a switch, off by default; Windows and macOS — on Linux it is not offered, background backups are not supported there yet). On, Emerald starts briefly without a window at login and then every hour, makes the backups that are due by the same rule, into the same folder, and ends. It runs only while you are logged in, needs no admin rights and no stored password, and does nothing while Emerald is open — the app backs up itself then. A password change or deleting a vault's files waits until a background backup of that vault is done. A vault that is locked or encrypted needs no password for it. If a run fails — a drive that is not connected, say — the row shows it the next time Emerald is opened, and the next hourly run tries again; below the switch stands when the background last checked. Behind it is a scheduled task (Windows) or a launch agent (macOS) of your user, named after the app; switching off removes it, and every start of Emerald points it at the program again, so an update or a moved app does not break it. On macOS Emerald has to lie in Applications (not be started from the disk image); macOS announces the agent as a background item, and if Emerald is turned off under System Settings → General → Login Items, the switch cannot be turned on. With the vault or the backup folder in Documents, Desktop, iCloud or on another drive, macOS may ask once for access. Uninstalling Emerald while the switch is on leaves the task behind: switch it off first, or delete "Emerald automatic backup (…)" in the Task Scheduler (on macOS the `….auto-backup.plist` in `~/Library/LaunchAgents`).
- What is saved is a **raw backup**: the vault's database, pictures, icons, key and settings exactly as they lie on the disk — encrypted as they are there, so writing one asks for no password, and it opens only with that vault's password or recovery key. An unencrypted vault's raw backup is unencrypted like the vault and opens without a question. The vault that is open is copied in one consistent state while you keep working.
- Files are named `emerald-auto-…-YYYY-MM-DD.vault.emerald`, one per vault and day. **Keep** (3, 5, 10, 30 or all; default 10) decides how many stay per vault — older automatic backups are deleted, backups saved by hand never are.
- The **folder** is each vault's own `backups/` folder unless one is picked — any folder, including one on another drive. A tip below says why picking one is wise: backups inside the vault folder go down with its drive; a cloud folder or another drive is safer. The choice belongs to this computer, not to the vaults.
- Every ticked vault shows the date of its last backup and has **Back up now**. If a backup fails — the picked folder's drive is not connected, say — its row says so and the start page button in the rail shows a red dot that leads there.
- The file name carries the start of the vault's id on this computer. A vault folder that is removed and opened again — or opened on another computer — gets a new id: its earlier automatic backups stay where they are, but are no longer counted or pruned.

For the file structure and per-mode semantics, see [DB Backup / Restore (`.vault.emerald`) in `database.md`](database.md#db-backup--restore-vaultemerald).

## Image Storage and Cleanup

Images are written into the vault's own `images/` folder, named after a hash of their content, so the same picture added twice is stored once. Entries refer to them by filename alone, which keeps a vault folder portable.

Wherever an image is added — the text, an image field, covers, a canvas, an import — a photo that arrives as PNG (a photo pasted from the clipboard, for instance) is stored as JPEG at full size, with no visible difference and about a fifth of the space. Screenshots, graphics and anything with transparency stay PNG. Settings → Entries → Images can switch this off and set a largest edge length and file size for inserted images. Backups and sigil drawings are stored as they are. An image chosen as an icon — of an entry, a template, a block or a language — is shrunk to 128px instead, sharp on high-resolution screens, and kept apart from the pictures: it does not appear in "Images". A cover image is a picture like any other and appears there, with its entry as the place that uses it.

A picture taken into [Images](#images) is never unused, wherever it appears. Nothing deletes an image automatically. **Settings → Storage → Unused images** scans on demand: *Scan* reports how many images nothing points at and how much space they take, *Remove* deletes exactly those. It is manual on purpose — an image just inserted but not yet saved would otherwise look unused.

## Image Upload Validation

Every image upload accepts only **PNG**, **JPEG**, **GIF**, **WebP** and **SVG**; anything else is rejected before processing. This covers icons and cover images of entries; template and block icons; and images inserted into the editor via the toolbar, paste, or drag-and-drop from the file manager. Icons (of entries, templates, blocks and languages) refuse SVG on top of that, also when they arrive in a backup or an `.emerald` file.

A rejected file from a file picker shows an inline error near the control, cleared after 2.5 seconds. When every file dragged into the editor has an unsupported format, a dialog lists the allowed formats instead of silently ignoring the drop — except Emerald and Markdown files, which open the import window instead.

**Size limits.** Settings → Entries sets a per-vault maximum edge length (1024–3840px, or original) and file size (1–20 MB, or unlimited) for inserted images. Every insert path — paste, drag-and-drop, the toolbar, a field block's image — applies them the same way: the image is scaled down to the edge limit first (GIF and SVG are left alone, since scaling would lose the animation or the vectors), then checked against the size limit; one still too large is rejected with a notice naming the limit. The same notice covers unsupported formats where an insert path has no message line of its own.

## Context Menus

Right-click any entry in the left sidebar or in any list view (List, Cards, Cards in full width, Timeline) for three core actions — most menus add **Open in new tab**:

**Duplicate.** Creates a copy with " (Copy)" appended to the title ("Untitled Entry (Copy)" for an untitled one) and opens it. Every content field is copied, blocks included — a loaded sigil stays charged in the copy.

**Rename.** Edits the title inline in the list item, starting from the stored title. Enter or clicking away saves; Escape cancels; an empty name changes nothing.

**Delete.** Moves the entry to the Trash and shows a 5-second undo toast in the bottom-right corner. If the entry is open, the view navigates away.

**Text editing context menu.** Right-clicking an input, textarea or other editable field offers Cut, Copy, Paste and Select all; right-clicking selected read-only text offers Copy. This replaces the webview's native menu everywhere except the rich-text editor, which keeps the native one for its spell-check suggestions. The commands are the same as in the title bar's Edit menu.

## Settings

Settings are **per vault** — stored in the vault's own `settings.json`. Switching vaults switches the whole configuration, and a vault folder copied to another machine keeps its settings; a new vault starts with the defaults. Language, theme, updates, About and the automatic backup belong to the installation and live on the [start page](#vaults). The window has six pages:

- **General** — the two fonts, interface size and editor text size (see [Typography](#typography), [Sizing](#sizing)).
- **Sidebar** — which list the left entry list shows (All entries, one dashboard's entries, or the tasks), and how many entries it lists before "Show more".
- **Entries** — the emoji picker's default set, how inserted images are stored (photos as JPEG, size limits), whether new tags may appear on the spot (typed, from a template, from an import), **Automatic formatting** (Markdown shortcuts such as `# ` or `**bold**`; typography such as curly quotes, dashes, arrows and fractions; auto-links for typed or pasted addresses — each its own switch, applying to editors opened afterwards).
- **Security** — remember on this device, lock now, change password (see [Vault Encryption](#vault-encryption)).
- **Sync** — a placeholder: sync comes in v0.3.0 (see [Sync](#sync)).
- **Storage** — how long the Trash keeps deleted items, and the unused-images cleanup (see [Image Storage and Cleanup](#image-storage-and-cleanup)).

Each section has a short description under its heading, and a tooltip where useful.

## Updates

The start page shows the installed version at the bottom of its left column; the right of its foot checks for a new one and installs it; **Emerald → Check for Updates…** opens the start page and checks. A check ends in one of three states: a newer version is offered, Emerald is up to date, or the source could not be reached. A source that *answers* without offering anything — including a 404, which every source returns until a release carries a manifest — counts as up to date; only a request that doesn't get through reports as unreachable. Technical error text goes to the console, not the window.

Finding an update downloads nothing by itself: the version and a **Download and install** button appear, with a progress bar during the download, and the app restarts into the new version. Its changelog section shows on pointing at the find. Vault data is untouched — an update replaces the application, not its content.

With **Check for updates on start** on (the default), the app checks once per launch. A find only shows a small dot on the start page button in the left rail; clicking it opens the start page and checks again. Nothing opens or installs on its own.

**Update server**, at the bottom right of the start page, opens a small panel with the source and the check on start. The source is a free-text address field. Empty — the normal state — uses the built-in addresses: `the-emerald-app.de` first, the GitHub release manifest as a fallback. It exists so a moved address can be fixed without a new build; the signing key is *not* editable, so a wrong address can only fail to deliver, never deliver something else (see [In-App Updates](security.md#in-app-updates)). Only complete `https` addresses are accepted, and changing the source clears the last result. Ticking **Check for updates on start** saves just that checkbox, leaving an unsaved address in the field as it is; the Reset beside the field clears it.

Windows and macOS update in place. Linux is currently not supported and the release manifest has no Linux entry, so existing Linux installs get no further updates (a `.deb` install would say so and point to the website; an AppImage would update in place once Linux is built again).

## Language

The menu at the bottom left of the start page, a flag beside each name, switches the language between English, German, Spanish and French. It belongs to the installation, not to a vault: every vault opens in it, and it does not sync. The first start takes the system language if it is one of these four, English otherwise, and a language chosen later stays; the other languages load the first time they are selected.

## Typography

Settings → General has two independent font controls:

- **UI font** — the typeface of the application shell, sidebars, settings, lists and all other non-editor UI. Default: **Inter**.
- **Editor body font** — the typeface of the editor body, entry titles, and the read-mode body of entries. Default: **Lora**.

Both offer the same choice, searchable, with a sample beside each name. On top the eight typefaces that come with the app: Inter, Source Sans 3, Nunito, IBM Plex Sans, Alegreya, Cormorant Garamond, Lora and Merriweather. They ship with the app (Latin and Latin Extended), so they look the same offline and nothing is fetched from the network. Serif fonts fall back to Georgia, sans-serif ones to Segoe UI / system-ui.

Below them, under **On this computer**, every font installed on the machine (Windows and macOS), read once when the app starts — a font installed meanwhile shows after a restart. The vault stores such a font by name. On a computer that lacks it — the vault opened elsewhere, the font uninstalled — it stays chosen, marked **not installed**, and the editor falls back to Georgia, the interface to Segoe UI / system-ui, until it is installed or another font is picked.

There is no separate heading font: headings in the editor and entry titles use the editor body font, sized by heading level.

**Editor text size** — a separate setting (14–22px, default 17px) for text in the editor body and in field values, independent of the interface size.

## Sizing

**Interface size** (Settings → General, 90/100/110/120%, default 100%) scales the whole window as a zoom rather than scaling individual elements, so fixed-width columns and panels grow along with the text instead of the text overflowing them.

## Theming

Emerald ships with two themes, selectable on the start page's **Appearance**. Like the language, the theme belongs to the installation and does not sync:

- **Emerald Noctis** — dark, with warm stone tones and jade green accents. The default.
- **Emerald Parchment** — light, with warm parchment backgrounds, flat bordered panels and adapted accents.

**Custom themes:** **Import theme** on the same page adds a theme file to this installation and selects it; pointing at one offers to remove it. It sets colours only; see [Custom Themes](themes.md).

The whole UI, the canvas included, follows the chosen theme. For how themes are built and how to add one, see [Architecture → Theming System](architecture/appearance.md#theming-system).
