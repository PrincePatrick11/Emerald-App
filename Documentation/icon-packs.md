# Icon Packs

An icon pack decides how the interface's symbols are drawn. Two are built in: **Lucide**, the default, and **Emerald Cut**, Emerald's own set, where the corners lucide rounds are cut at 45°. A pack of one's own is a small JSON file; the plus of Settings → Design → Icons adds it to this installation (`device.json`) and selects it.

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

## What a pack can and cannot do

- **A pack may be partial.** A symbol it does not draw comes from Lucide. After an import the card says how many of the symbols the pack draws.
- **Only path data is accepted.** A value has to start with a move to a point, go on from there, and may contain path commands, numbers and their separators, up to 2000 characters. Anything else — markup, a URL, a name the app does not know — is dropped, and a file left with no symbol is refused. So a shared pack cannot load anything or change anything but the drawing.
- **Size, colour and spacing stay the app's.** The four icon sizes of [design.md](design.md#icon-sizes) and the colour of the text apply to every pack.
- **Limits:** a file of up to 64 KB, three imported packs per installation.
- **The names are Emerald's own**, not lucide's file names: `trash`, `close`, `edit`, `tags`. A symbol the app adds later is drawn by Lucide in an older pack until the pack names it.

## How it works

`lib/iconPacks.ts` holds the format, the checks and the built-in packs; the paths of the Emerald Cut are in `lib/emeraldIcons.ts`. The choice (`iconPack`) and the imported packs (`customIconPacks`) are device settings, stored and mirrored like the theme. `deviceStore` hands the pack in use to `lib/iconPackState.ts`, and every icon component of `lib/emeraldIconSet.ts` reads it there: it draws the pack's path for its symbol name, or lucide's own glyph when the pack has none. Switching packs redraws the interface at once, without a reload.
