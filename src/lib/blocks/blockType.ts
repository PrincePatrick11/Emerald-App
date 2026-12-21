import type { LucideIcon } from 'lucide-react';
import type { ListInfoProvider } from './listInfo';
import type { RefReporter } from './toolkit';
import type { BlockInstance, BlockTypeId } from './types';

/**
 * What a block type is and brings along — the interfaces through which the
 * app learns everything it has to know about a block and can do with it.
 * Nothing about a type is wired into views, lists or categories: a view asks
 * the type (`resolveBlockType`) and works with what comes back.
 *
 * Two ground rules hold for every interface:
 * - **Blocks deliver values, the app builds the display.** No interface
 *   returns markup or components (the component half lives in
 *   `components/blocks/blockViews.ts`); what comes back is data.
 * - **The user before the block before the category.** Where a block
 *   suggests something the user or the category can also set (the icon),
 *   the user's own value wins — unless the type says its value is not to be
 *   overridden — and the block's beats the category's (`resolveProperty`).
 *
 * Built-in types (`origin: 'core'`) fix their behaviour here; a user-built
 * block is a `core.fields` whose settings decide more. The shape is meant to
 * carry a later extension API (`origin: 'plugin'`) unchanged.
 *
 * Numbers in the comments are those of the concept "block interfaces";
 * interfaces whose turn comes in a later step are declared, and no type
 * fills them yet.
 *
 * Import rule as for all of `lib/blocks`: pure — no React, stores or TipTap.
 */

export type BlockGroup = 'text' | 'fields' | 'sigil' | 'media' | 'reference' | 'moon' | 'astro' | 'runes';

/** Where a block is: the entry it belongs to, and its date. `null` outside an entry (a template, a block definition). */
export interface BlockContext {
  entryId: string | null;
  /** The entry's day, local `yyyy-MM-dd` (`entryDate` in the toolkit). */
  entryDate: string | null;
  /** When the entry was made, as stored (ISO) — for a block that needs the hour, not just the day (`blockMoment`). */
  entryCreatedAt: string | null;
  /** Today, local `yyyy-MM-dd`: what is due or concealed depends on it. */
  today: string;
}

/**
 * One value a block delivers — for the info line, property rows, filters and
 * sorting. The app words and formats it: a `link` by its target's current
 * title (`linkValueTitle`; the name stored with it only once the target is
 * gone), a `phrase` as a text key (after an optional symbol: "ᚠ Fehu").
 */
export type BlockValue =
  | { kind: 'date'; iso: string }
  | { kind: 'text'; text: string }
  | { kind: 'number'; value: number }
  | { kind: 'bool'; value: boolean }
  | { kind: 'link'; id: string; targetKind: string; label: string }
  | { kind: 'phrase'; key: string; symbol?: string; params?: Readonly<Record<string, PhraseParam>> };

/** A value put into a phrase's text (`{{name}}`): as it is, or (`key`) itself a text to translate. */
export type PhraseParam = string | { key: string };

/** Translates a key, with values to put into its text. */
export type PhraseT = (key: string, params?: Record<string, string>) => string;

/**
 * What a value is called: a text key for a type's own names, or — for what
 * the user named (a field of a custom block) — the name itself.
 */
export type BlockValueLabel = { labelKey: string; label?: never } | { label: string; labelKey?: never };

/**
 * A name as names are told apart: spaces at the ends and in a row, and case,
 * do not count — the same on every system (no locale), since keys made of it
 * are stored and travel with backups.
 */
export function nameForm(name: string): string {
  return name.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
}

/** The name of a value in the current language (`t` translates a key). */
export function valueLabel(named: BlockValueLabel, t: (key: string) => string): string {
  return named.label ?? t(named.labelKey);
}

/** A `phrase` value worded: its symbol, then its text with its values put in. */
export function phraseText(value: Extract<BlockValue, { kind: 'phrase' }>, t: PhraseT): string {
  let text: string;
  if (value.params) {
    const params: Record<string, string> = {};
    for (const [name, param] of Object.entries(value.params)) params[name] = typeof param === 'string' ? param : t(param.key);
    text = t(value.key, params);
  } else {
    text = t(value.key);
  }
  return value.symbol ? `${value.symbol} ${text}` : text;
}

/* ---------------- 2 Export ---------------- */

/** The formats a block is asked for (`.emerald` carries the block itself, unasked). */
export type BlockExportFormat = 'pdf' | 'html' | 'markdown';

/**
 * One piece of what a block shows in PDF, HTML, Markdown — the app lays them
 * out per format and words them (#151):
 * - `row` is "label: value" (a missing value shows as a dash), labelled by a
 *   text key or by a name the user gave (a field's),
 * - `html` is markup the block already holds in its readable form (a link
 *   chip, an escaped text),
 * - `image` is a stored picture, its alt text a key or — without one — the
 *   block's title; `paper` marks a transparent, dark-inked picture that the
 *   HTML file (the only format with a dark view) lays a light ground behind,
 * - `list` is values one after another in an order that counts (the runes
 *   of a bindrune), each worded like a row's value,
 * - `heading` is a part's label (a sigil's "Charge"), one level below the
 *   block's title (`export-part`),
 * - `concealed` is content the reader uncovers: in HTML covered under its
 *   heading (`labelKey`, if any), with a switch to uncover it; in the formats
 *   without one (PDF, Markdown) it is left out, heading and all. A block that
 *   wants it missing even in HTML leaves it out itself.
 */
export type BlockExportPart =
  | { kind: 'text'; text: string }
  | { kind: 'html'; html: string }
  | { kind: 'image'; file: string; altKey?: string; paper?: boolean }
  | { kind: 'list'; items: BlockExportValue[] }
  | { kind: 'heading'; labelKey: string }
  | ({ kind: 'row'; value: BlockExportValue | null } & BlockValueLabel)
  | { kind: 'note'; textKey: string }
  | { kind: 'concealed'; labelKey?: string; until: string | null; parts: BlockExportPart[] };

/**
 * The value of an export row: a value the app formats, markup the block holds
 * in readable form, or a stored picture (its alt text the row's label unless
 * given).
 */
export type BlockExportValue =
  | BlockValue
  | { kind: 'html'; html: string }
  | { kind: 'image'; file: string; alt?: string };

/** Where a block is exported: the format asked for, the entry's day, and what the entry's blocks conceal today. */
export interface ExportContext {
  format: BlockExportFormat;
  /** The entry's day, local `yyyy-MM-dd`, as `BlockContext.entryDate`; `null` outside an entry. */
  entryDate: string | null;
  /** When the entry was made, as `BlockContext.entryCreatedAt`. */
  entryCreatedAt: string | null;
  today: string;
  /** Block or part IDs concealed by the entry's effects (`entryEffects`), until a day or (`null`) until lifted. */
  concealed: ReadonlyMap<string, string | null>;
}

/** What the search and the entry's effects need to know of where they read: today, for what is concealed until a day. */
export interface ReadContext {
  today: string;
  /**
   * Read as if nothing were concealed — for the stored row text (`blocks.text`),
   * which outlives the day it was written; whoever searches it applies the
   * concealing then.
   */
  revealAll?: boolean;
}

/* ---------------- 3 Properties ---------------- */

/** A row a block adds to the entry's properties panel. */
export type BlockPropertyRow = BlockValueLabel & {
  key: string;
  icon?: LucideIcon;
  value: BlockValue;
};

/**
 * What a block adds to the entry's properties: rows of its own, and values it
 * suggests for the icon and tags — and the block's own properties, its
 * name and icon, where it carries them itself. Suggested values are told apart from
 * the user's (`resolveProperty` says where each one comes from).
 *
 * Tags of a block hold only while the block is there: they are never
 * written into the entry's own tags, but count in view filters and the
 * tags view. They are reported with the block's references (`block_refs`,
 * kind `tag`), which is why `tags` reads the block alone, without context.
 * A hidden block is still there: it keeps giving its tags, while its rows
 * and icon are not shown (`blockSuggestions`).
 */
export interface BlockProperties {
  /** The cheap pre-check on the raw content, as `ListInfoProvider.mayContribute`: lists stay fast. */
  mayContribute: (content: string) => boolean;
  rows?: (block: BlockInstance, ctx: BlockContext) => BlockPropertyRow[];
  /** An emoji or an icon file, or `null`. */
  icon?: (block: BlockInstance, ctx: BlockContext) => string | null;
  /** Tag IDs. */
  tags?: (block: BlockInstance) => string[];
  /** May the user's own icon take the place of the block's? */
  overridable: { icon: boolean };
  /**
   * What this block is called and its icon in the frame, the properties' block
   * list and the menus, where it carries its own (a custom block's copy, a single
   * field); else the type's. Read whether or not `mayContribute` holds.
   */
  name?: (block: BlockInstance) => BlockInstanceName;
}

/** A lucide icon, or an emoji or icon file the block carries itself. */
export type BlockGlyph = LucideIcon | string;

/** A block's own name and icon (`BlockProperties.name`); a part missing is the type's. */
export interface BlockInstanceName {
  name?: BlockValueLabel;
  glyph?: BlockGlyph;
}

/* ---------------- 4 / 9 Filter, sort, date ---------------- */

/**
 * The kinds of value a view can filter and sort by. Each kind brings its
 * own comparisons (`lib/blocks/valueConditions.ts`); a type says only which
 * kind a value is — general code never knows a block type.
 */
export const BLOCK_VALUE_KINDS = ['date', 'number', 'bool', 'choice', 'link', 'text'] as const;
export type BlockValueKind = (typeof BLOCK_VALUE_KINDS)[number];

/**
 * An option of a `choice` value: a stable ID (what an entry holds and a
 * condition names), its name — a text key, or the user's own for a custom
 * block's choice — and an optional symbol before it ("🌕", "♐").
 */
export type BlockValueOption = BlockValueLabel & { id: string; symbol?: string };

/**
 * One value a type offers views — the catalog "+ Condition" and the sort list
 * read: independent of any entry (also when no entry holds it yet), or
 * brought along by the entries that hold it (`BlockFieldValue.offer`).
 * `key` is the same in every entry for the same value (`sigil.targetDate`,
 * `field:<element ID>`, `field:name:<kind>:<code>`), unique across all types.
 */
export type BlockValueOffer = BlockValueLabel & {
  key: string;
  kind: BlockValueKind;
  /** A `choice`'s options, in their natural order (the moon's phases, the signs, a custom choice's own). */
  options?: readonly BlockValueOption[];
  /**
   * The options are only those the entries hold now (an offer gathered from
   * them): a condition on another one is still complete — it matches nothing,
   * as one on a value no entry holds does — instead of dropping out.
   */
  openOptions?: boolean;
  /** Offered to sort by: an order that means something (a date, a number) — not a moon phase. */
  sortable: boolean;
};

/**
 * The offers of one block in the catalog, under its name: a built-in type
 * as one group, the fields block one per custom block (`custom`).
 */
export interface BlockValueGroup {
  /** Stable for the menu: the type's ID, or the custom block's definition ID. */
  id: string;
  name: BlockValueLabel;
  glyph: BlockGlyph;
  custom: boolean;
  offers: readonly BlockValueOffer[];
}

/**
 * What the catalog is made from beyond the types: the custom blocks there
 * are. Described by shape, not by the block builder's own type: what an
 * element is, the type that reads it knows (`kinds/fields.ts`).
 */
export interface ValueOfferContext {
  /** The live custom block definitions (not in the trash), in their order. */
  definitions: readonly { id: string; name: string; icon: string; elements: readonly unknown[] }[];
  /**
   * The offers entries' blocks brought along with their values
   * (`BlockFieldValue.offer`), with the type of the block — the catalog groups
   * them under that type's name. None: only what types and definitions offer.
   */
  seen?: readonly SeenOffer[];
}

/** An offer an entry's block brought along with its value (`BlockFieldValue.offer`), and the block's type. */
export interface SeenOffer {
  type: string;
  offer: BlockValueOffer;
}

/**
 * The value an entry's block holds under a key — the data a condition tests
 * and a sort orders, by kind. A `choice` holds its option's ID; its name comes
 * from the offer. A date is a local day, `yyyy-MM-dd` (a longer ISO string is
 * read by its day).
 */
export type BlockFieldData =
  | { kind: 'date'; iso: string }
  | { kind: 'number'; value: number }
  | { kind: 'bool'; value: boolean }
  | { kind: 'choice'; option: string }
  /** `ids`: every target the entry holds under the key, for "links to" (`id` is the first, which sorting uses). */
  | { kind: 'link'; id: string; targetKind: string; label: string; ids?: string[] }
  | { kind: 'text'; text: string };

/** What a block holds under one of its offers' keys. */
export interface BlockFieldValue {
  key: string;
  /** `null`: the block has the value, but empty (a field not filled in, a charge without a date). */
  value: BlockFieldData | null;
  /** Of several values under one key, the lowest rank (then the first) is the entry's — as in the info line; 0 if missing. */
  rank?: number;
  /**
   * The value's own offer, for a value no list of the type's can name
   * beforehand — what only entries hold (a field of no custom block). The
   * catalog gathers these from the entries (`ValueOfferContext.seen`): of the
   * same key in several entries, the first one's kind, every one's options,
   * and the spelling most of them use.
   */
  offer?: BlockValueOffer;
}

/**
 * The values a block offers to filter and sort by (interfaces 4 and 9). Data,
 * not display: a hidden block still has them (a concealed sigil still sorts
 * by its target date).
 *
 * - `offers` is the catalog — what the type can deliver, with kind and
 *   options — either the type's own list (one group under the type's name),
 *   or, for a type whose values the user builds, groups made from `ctx`.
 * - `read` is what one block holds, under the offers' keys. A value under a
 *   key the catalog does not offer is ignored — unless it brings its own
 *   offer (`BlockFieldValue.offer`): then the entries holding it offer it.
 *
 * Read through `entryBlockValue` (`entrySummary.ts`); the catalog through
 * `blockValueCatalog` (`blockTypes.ts`).
 */
export interface BlockValues {
  offers: readonly BlockValueOffer[] | ((ctx: ValueOfferContext) => BlockValueGroup[]);
  /** The cheap pre-check on the raw content, as `ListInfoProvider.mayContribute`. */
  mayContribute: (content: string) => boolean;
  read: (block: BlockInstance, ctx: BlockContext) => BlockFieldValue[];
  /**
   * Keys a type's own groups (from `ctx`) hold but do not offer — a field its
   * custom block switched off for views. What entries bring along under such
   * a key stays out of the catalog too: the vault's own setting decides.
   */
  withheld?: (ctx: ValueOfferContext) => string[];
}

/* ---------------- 6 Effect on the entry ---------------- */

/** What a block does to the whole entry: lock it, lock or conceal blocks and parts of blocks. */
export interface BlockEntryEffect {
  lockEntry?: boolean;
  /** With `lockEntry`: the text key saying why and how to lift it ("unload the sigil first"). */
  lockReasonKey?: string;
  /** Block (or part) IDs that cannot be edited. */
  locked?: readonly string[];
  /** Block (or part) IDs concealed, until a day or (`null`) until lifted. */
  concealed?: ReadonlyMap<string, string | null>;
}

/**
 * How a type acts on its entry. Read for every list row (an entry locked
 * from the list's menu), hence the cheap pre-check as for the info line.
 * The effects of all blocks are folded by `entryEffects` (`blockTypes.ts`).
 */
export interface BlockEntryEffects {
  mayContribute: (content: string) => boolean;
  read: (block: BlockInstance, blocks: readonly BlockInstance[], ctx: ReadContext) => BlockEntryEffect;
}
/* ---------------- 7 Storage ---------------- */

/**
 * Where a block keeps what it gathers: a tag its pictures carry and its
 * picture list shows first. A fixed ID, so vaults and backups agree on it;
 * the tag is made with the name when first needed, and is an ordinary tag
 * otherwise — renamable, deletable.
 */
export interface BlockStorage {
  tag: { id: string; name: string };
}

/* ---------------- 10 Actions ---------------- */

/**
 * A command of its own in the block's menu while editing — and, with
 * `inRead`, in the "Actions" section of the properties panel while reading.
 * The mounted view carries it out (`useBlockAction`); the type only declares it.
 */
export interface BlockActionDef {
  id: string;
  labelKey: string;
  icon: LucideIcon;
  inRead: boolean;
  /** Offered only if this holds (a canvas with nothing on it has no picture to save). */
  available?: (block: BlockInstance) => boolean;
  /**
   * In the block's settings field the action is a row: its name (`nameKey`,
   * else `labelKey`) and a button at the right saying `buttonKey` — what is
   * set now or the deed ("Save …").
   */
  nameKey?: string;
  buttonKey?: (block: BlockInstance) => string;
}

/* ---------------- 12 Copy ---------------- */

export interface BlockCopyContext {
  /** Old block ID → new one, for every block copied in the same go (one when duplicating, all of a template). */
  ids: ReadonlyMap<string, string>;
}

/* ---------------- 14 Settings ---------------- */

/**
 * A setting of a block, described by its type and shown alike for every
 * block. Stored per block (`data-block-settings`), read with
 * its start value through `readBlockSettings`.
 *
 * In a block's settings field (`BlockSettingsField`, built like the app's
 * settings page) every setting is a row — its `icon`, its name, a "?" with
 * its `hintKey`, the control at the right: a switch for a toggle, segments
 * for a choice, a menu for a choice too long for segments (`menu`).
 * Settings that follow each other under the same `groupLabelKey` (or none)
 * stand on one card, titled by it. A card of switches that all carry a
 * `symbol` (a character such as "☉") and no icon is a row of symbols to
 * switch, each named by its tooltip.
 */
export type BlockSettingDef =
  | {
    key: string; labelKey: string; kind: 'toggle'; initial: boolean;
    symbol?: string; icon?: LucideIcon; hintKey?: string; groupLabelKey?: string;
  }
  | {
    key: string; labelKey: string; kind: 'select'; options: readonly BlockSettingOption[]; initial: string;
    icon?: LucideIcon; hintKey?: string; groupLabelKey?: string;
    /** A menu to open instead of segments, for options too long to stand side by side. */
    menu?: boolean;
  };

/** An option of a choice. With an `icon` the bar shows it instead of the label, which becomes its tooltip and accessible name. */
export interface BlockSettingOption {
  value: string;
  labelKey: string;
  icon?: LucideIcon;
}

export type BlockSettingValue = boolean | string;

/* ---------------- 16 Display ---------------- */

/** Where a block stands on the page. */
export type BlockAlign = 'left' | 'center' | 'right';

/** How large a block is drawn: three steps within the text column, `wide` its whole width. */
export type BlockSize = 'small' | 'medium' | 'large' | 'wide';

/** A way the block can show itself while reading (a figure complete or as its picture alone, the moon phase short or large). */
export interface BlockReadView {
  /** Stable: stored with the block. */
  id: string;
  labelKey: string;
  icon?: LucideIcon;
  /**
   * In this view the block takes the column's width (a figure complete: its
   * picture beside its values), whatever its alignment and size say: those act
   * only in the other views and are offered only while one of them is chosen.
   */
  fullWidth?: true;
}

/** The prefix of the keys of fields — a custom block's (`field:<element ID>`) and those by name (`field:name:<kind>:<code>`); no type's own value offer may use it (`registerBlockType` refuses one). */
export const FIELD_VALUE_PREFIX = 'field:';

/** The prefix of the keys the display choices are stored under; no type's own setting may start with it (`registerBlockType` refuses one). */
export const DISPLAY_KEY_PREFIX = 'display.';

/**
 * What a type can do about how it is shown — the same offer for every type
 * that has it: the settings field (`BlockSettingsField`) shows the choices, and
 * stores the choice with the block's settings (`blockDisplayOf` in `display.ts`).
 * A part missing is not offered. A value not stored is the type's `initial`.
 */
export interface BlockDisplayCaps {
  align?: { initial: BlockAlign };
  /** `options`: the sizes offered, in this order; missing: all four. */
  size?: { initial: BlockSize; options?: readonly BlockSize[] };
  /** At least two views, else there is nothing to choose. */
  views?: { options: readonly BlockReadView[]; initial: string };
}

/** An entry of "Add block" and of the built-in blocks in the Blocks view. A type may offer several (the fields block one per kind of field). */
export interface BlockPreset {
  /** Stable: "Add block" and the Blocks view name an entry by it. */
  id: string;
  labelKey: string;
  /** Explanation as a tooltip in the overview of the Blocks view — only where the label is not enough. */
  descriptionKey?: string;
  icon: LucideIcon;
  group: BlockGroup;
  create: () => BlockInstance;
}

/* ---------------- The type ---------------- */

export interface BlockTypeDef {
  id: BlockTypeId;
  origin: 'core' | 'plugin';
  icon: LucideIcon;
  labelKey: string;
  descriptionKey: string;
  group: BlockGroup;
  /** What "Add block" offers of the type, in this order; none: it is not offered. */
  presets?: readonly BlockPreset[];
  /**
   * 13 — version of the stored data format (`data-block-v`, missing = 1). A
   * lower one is brought up by `upgrade` when the block is read into a stack.
   * A higher one comes from a newer app: the block is unreadable here
   * (`blockReadState`), like one of an unknown type.
   */
  dataVersion: number;
  upgrade?: (block: BlockInstance, from: number) => BlockInstance;
  /**
   * 13 — is the block's stored data damaged (JSON that cannot be read)? Then
   * it is unreadable (`blockReadState`): no interface of the type is asked,
   * the app shows a notice and saves it unchanged. Missing: never.
   */
  isBroken?: (block: BlockInstance) => boolean;
  /**
   * 15 — the text editors the block holds, in order: `''` for the block
   * itself (the text block), else a key below it (a custom block's text field,
   * `<block ID>:<key>`). The stack hosts them all alike — toolbar, link
   * requests, drops, the caret in a new block, the page's placeholder in the
   * first one that is a block of its own.
   */
  textEditors?: (block: BlockInstance) => string[];

  /** 1 — what the block adds to its entry's info line in lists. */
  listInfo?: ListInfoProvider;
  /**
   * 2 — how the block appears in PDF, HTML and Markdown, per format (#151);
   * without it, its readable markup. A part of the block the entry's effects
   * conceal (`ctx.concealed`) is the block's own to show covered or leave
   * out; a block concealed as a whole the export covers (HTML) or leaves out.
   * May take its time (a promise): the altar draws a picture it has not kept yet.
   */
  export?: (block: BlockInstance, ctx: ExportContext) => BlockExportPart[] | Promise<BlockExportPart[]>;
  /** 3 — rows and suggested values for the entry's properties; the panel shows them, a suggested value marked as the block's. */
  properties?: BlockProperties;
  /** 4 / 9 — values to filter and sort views by: the catalog of what it offers, and what a block holds. */
  values?: BlockValues;
  /** 6 — what the block does to the whole entry: lock it, lock or conceal blocks or parts. */
  entryEffect?: BlockEntryEffects;
  /** 7 — the tag the block's pictures go under. */
  storage?: BlockStorage;
  /** 8 — the text the search finds; none if missing. A part the block conceals today it leaves out itself. */
  searchText?: (block: BlockInstance, ctx: ReadContext) => string;
  /** 10 — commands of the block. */
  actions?: readonly BlockActionDef[];
  /** 11 — what the block points at: entries and tasks (the link directory, `links`), pictures, icons (`block_refs`). Tags come from `properties.tags`. */
  refs?: (block: BlockInstance, report: RefReporter) => void;
  /**
   * 11 — whether the block's links still count in "Linked entries" (and so in
   * "include linked entries" of the export) while it is hidden (the eye).
   * Hidden, a block contributes only what its type says; its references are
   * stored all the same, so no picture of it is cleaned away. Decided when the
   * block is written (and on every rebuild of the link directory), not when
   * it is read. No built-in type sets it; it is there for a type whose links
   * matter while it is hidden.
   */
  linksWhenHidden?: boolean;
  /**
   * 11 — the block without its link to an entry or task, where no mounted text
   * editor holds it ("Linked entries" removing one): a link field emptied, a
   * chip in a text turned into its word, a sigil's charging technique cleared.
   * `t` words what the block writes
   * along (its readable markup). The same block if it holds none.
   */
  withoutLink?: (block: BlockInstance, target: string, t: (key: string) => string) => BlockInstance;
  /** 12 — the block as a copy (it already carries its new ID): what it points at inside the copied blocks follows. */
  copy?: (block: BlockInstance, ctx: BlockCopyContext) => BlockInstance;
  /** 14 — the settings the block offers. */
  settings?: readonly BlockSettingDef[];
  /** 16 — alignment, size and read views the block offers (`display.ts`); none: it offers none. */
  display?: BlockDisplayCaps;
}
