# Icon Packs

An icon pack decides how the interface's symbols are drawn. Two are built in: **Emerald Cut**, Emerald's own set, where the corners lucide rounds are cut at 45°, and **Lucide**, which is the default. A pack of one's own is a small JSON file; the plus of Settings → Design → Icons adds it to this installation (`device.json`) and selects it.

## Format

```json
{
  "emeraldIconPack": 1,
  "name": "My Pack",
  "strokeWidth": 1.75,
  "icons": {
    "plus": "M12 5V19M5 12H19",
    "search": "M17 10.5A6.5 6.5 0 1 1 4 10.5A6.5 6.5 0 1 1 17 10.5ZM15.3 15.3L20 20"
  }
}
```

| Field | Meaning |
| --- | --- |
| `emeraldIconPack` | The format version, `1`. A file without it is refused. |
| `name` | Shown on the pack's card, up to 40 characters. |
| `strokeWidth` | The line width of every symbol, between 1 and 2.5. Left out, it is lucide's 2. |
| `icons` | One entry per symbol: its name and the `d` of an SVG path. |

Each symbol is **one path** on a 24×24 grid, stroked and not filled, with round caps and joins, in the colour of the text around it. Lucide keeps its drawing within 2 to 22 on both axes; a pack that does the same sits at the same size.

**Save template…** on the same card writes the whole Emerald Cut as such a file: every symbol name the app knows, each with its path. It is the place to start from, and the list of names.

## Making a pack

Packs are drawn in a vector program (Inkscape, Figma, Illustrator, Affinity Designer); the app has no drawing tool of its own.

1. **Save the template** and open it in a text editor. Each entry of `icons` is a symbol name and its path; paste a path into any SVG viewer to see which symbol it is. Give the pack its own `name`.
2. **Draw each symbol on a 24×24 artboard**, as lines without fill, and keep the drawing within 2 to 22. Draw at the size it is meant to have: the file is not scaled on import.
3. **Make it one path.** A symbol of several shapes has to be combined into a single path first (Inkscape: Path → Object to Path, then Path → Combine; Figma: Flatten). Rectangles, circles and lines count as shapes until they are converted. Text and strokes turned into outlines do not work, since the path is stroked and not filled.
4. **Copy the path data.** Export or copy the symbol as SVG and take the value of the `d` attribute of its `<path>`, nothing else. A `transform` on the path or on a group around it is not carried along: apply it in the program first, so the coordinates themselves lie on the 24×24 grid.
5. **Put it in the file** under the symbol's name, replacing the template's path. Delete the entries you do not draw; Lucide draws those.
6. **Import the file** with the plus. The card says how many symbols the pack draws; a symbol that is missing from that count had a value the check dropped.

To change a pack, edit the file, remove the pack in the app and import it again.

## What a pack can and cannot do

- **A pack may be partial.** A symbol it does not draw comes from Lucide. After an import the card says how many of the symbols the pack draws.
- **Only path data is accepted.** A value has to start with a move to a point, go on from there, and may contain path commands, numbers and their separators, up to 2000 characters. Anything else — markup, a URL, a name the app does not know — is dropped, and a file left with no symbol is refused. So a shared pack cannot load anything or change anything but the drawing.
- **Size, colour and spacing stay the app's.** The four icon sizes of [design.md](design.md#icon-sizes) and the colour of the text apply to every pack.
- **Limits:** a file of up to 64 KB, three imported packs per installation.
- **The names are Emerald's own**, not lucide's file names: `trash`, `close`, `edit`, `tags`. The template lists all of them. A symbol the app adds later is drawn by Lucide in an older pack until the pack names it.

## How it works

`lib/iconPacks.ts` holds the format, the checks and the built-in packs; the paths of the Emerald Cut are in `lib/emeraldIcons.ts`. The choice (`iconPack`) and the imported packs (`customIconPacks`) are device settings, stored and mirrored like the theme. `deviceStore` hands the pack in use to `lib/iconPackState.ts`, and every icon component of `lib/emeraldIconSet.ts` reads it there: it draws the pack's path for its symbol name, or lucide's own glyph when the pack has none. Switching packs redraws the interface at once, without a reload.
