import { create, type StoreApi, type UseBoundStore } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import { registerEditProbe } from './leaveGuardStore';
import { isDefinitionId, parseDefinitionDisplay, parseDefinitionElements } from '../lib/blocks/definitions';
import type { BlockDefinitionPatch } from './blockDefinitionStore';
import type { TemplatePatch } from './templateStore';
import type { VaultFileRead } from '../lib/vaultSettings';
import { tagNameKey } from '../lib/tagRefs';
import { storedImageNamesIn } from '../lib/schema';
import { isRecord } from '../lib/helpers';
import type { LanguageDraft } from '../lib/lexicon';
import type { ActiveView } from '../types';

/** What the page of a custom block edits — exactly what `updateDefinition` accepts. */
export type DefinitionDraft = Required<BlockDefinitionPatch>;

/**
 * Which categories a template's page has ticked (`add`) or unticked
 * (`remove`) as starting with it, as changes on top of the live
 * `categories.template_id` — so what changes elsewhere meanwhile shows, and
 * only what was toggled on the page is written. Kept sorted, so toggling
 * back and forth compares equal.
 */
export interface TemplateCategoryChanges {
  add: string[];
  remove: string[];
}

/**
 * What the page of a template edits: what `updateTemplate` accepts, and the
 * start-template changes of the categories — saved with "Done" like the rest.
 */
export type TemplateDraft = Required<TemplatePatch> & { categories: TemplateCategoryChanges };

/**
 * An open draft: the state on opening (`base`) and the edit
 * (`draft`). "Done" saves only what has changed relative to `base` —
 * whatever other places have written in the meantime (a renamed tag) stays in place.
 */
interface DraftEntry<T> {
  base: T;
  draft: T;
}

export interface DraftState<T> {
  /** Unsaved drafts per id. */
  drafts: Readonly<Record<string, DraftEntry<T>>>;
  saveDraft: (id: string, entry: DraftEntry<T>) => void;
  /** Finished: saved with "Done", cancelled or deleted. */
  clearDraft: (id: string) => void;
  /**
   * Remove all, including the persisted ones — when replacing from a backup,
   * where all tabs close as well. After a restore the same ids come back;
   * an old draft would otherwise overwrite the restored data with "Done".
   * (A vault switch only takes them out of memory:
   * `restoreDrafts`.)
   */
  clearAll: () => void;
}

export type DraftStore<T> = UseBoundStore<StoreApi<DraftState<T>>>;

/** The kinds of drafts — also the view type of their page and their key in `drafts.json`. */
type DraftKind = 'blocks' | 'templates' | 'lexicon';

/** Brings what was in the file into the shape of a draft — field by field, like `fromRow` does for a row. */
type Normalize<T> = (raw: Record<string, unknown>) => T;

const stores: { kind: DraftKind; store: DraftStore<unknown>; normalize: Normalize<unknown> }[] = [];

/* ---------------- Persisting alongside ---------------- */

/**
 * Drafts are persisted as they are typed, so a crash takes nothing that had
 * been typed — for an entry the autosave does that. In `drafts.json` in the
 * vault folder, via Rust: the call returns once the file has been
 * written (the window waits for it on close — the WebView's storage, which
 * writes with a delay, could not promise that), and the content of a vault
 * stays in its folder.
 */
/**
 * 2: template drafts carry tag IDs instead of names (a 1 is converted on read).
 * 3: language drafts (`lexicon`); a 2 has none and is read as it is — but a
 * build that only knows 2 leaves a 3 alone instead of dropping them.
 */
const DRAFTS_VERSION = 3;
const PERSIST_DELAY_MS = 400;


/** The vault whose drafts are in memory — `null` while none is loaded. Then nothing is written. */
let draftVaultId: string | null = null;
/** While `restoreDrafts` fills the stores: the filling itself writes nothing back. */
let hydrating = false;
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let unwritten = false;
let writing: Promise<void> = Promise.resolve();
let restoring: Promise<void> = Promise.resolve();

function schedulePersist(): void {
  if (!draftVaultId || hydrating) return;
  unwritten = true;
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => void flushDrafts(), PERSIST_DELAY_MS);
}

/**
 * Writes immediately whatever is still pending, and waits for it — ahead of
 * anything that ends the app (window close, update) or switches the vault.
 */
export function flushDrafts(): Promise<void> {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = null;
  if (!unwritten || !draftVaultId) return writing;
  unwritten = false;

  const vaultId = draftVaultId;
  const byKind = Object.fromEntries(
    stores
      .map(({ kind, store }) => [kind, store.getState().drafts] as const)
      .filter(([, drafts]) => Object.keys(drafts).length > 0),
  );
  // An empty object without drafts: Rust then removes the file.
  const contents = JSON.stringify(Object.keys(byKind).length ? { version: DRAFTS_VERSION, ...byKind } : {});
  writing = writing
    .then(() => invoke<void>('write_vault_drafts', { vaultId, contents }))
    .catch((err: unknown) => {
      // The draft stays in memory, and the next occasion writes again
      // — at the latest the closing of the window. Otherwise the disk would
      // hold a draft that was discarded long ago.
      if (draftVaultId === vaultId) unwritten = true;
      console.warn('[drafts] could not write drafts', err);
    });
  return writing;
}

/**
 * The drafts of one kind from the file — only what has the shape of a draft.
 * A draft without a name on both sides is not one this app
 * wrote, and one with no difference from the state on opening has
 * nothing to preserve: both are dropped instead of showing up as an empty page.
 */
function readKind(raw: unknown, normalize: Normalize<unknown>): Record<string, DraftEntry<unknown>> {
  const drafts: Record<string, DraftEntry<unknown>> = Object.create(null);
  if (!isRecord(raw)) return drafts;
  for (const [id, entry] of Object.entries(raw)) {
    if (!isDefinitionId(id) || !isRecord(entry)) continue;
    if (!isRecord(entry.base) || !isRecord(entry.draft)) continue;
    if (typeof entry.base.name !== 'string' || typeof entry.draft.name !== 'string') continue;
    const base = normalize(entry.base);
    const draft = normalize(entry.draft);
    if (JSON.stringify(base) === JSON.stringify(draft)) continue;
    drafts[id] = { base, draft };
  }
  return drafts;
}

/**
 * An older file: the template drafts carry tag names. They become
 * IDs of this vault's tags (case-insensitively); a name without
 * a tag is dropped.
 */
async function withTemplateTagIds(file: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(file.templates)) return file;
  const { getDb } = await import('../lib/db');
  const rows = await (await getDb()).select<{ id: string; name: string }[]>('SELECT id, name FROM tags');
  const byName = new Map(rows.map((r) => [tagNameKey(r.name), r.id]));
  const toIds = (side: unknown) => {
    if (!isRecord(side) || !Array.isArray(side.tags)) return side;
    const ids = side.tags.flatMap((name) => (typeof name === 'string' ? byName.get(tagNameKey(name)) ?? [] : []));
    return { ...side, tags: [...new Set(ids)] };
  };
  const templates = Object.fromEntries(Object.entries(file.templates).map(([id, entry]) => [
    id,
    isRecord(entry) ? { ...entry, base: toIds(entry.base), draft: toIds(entry.draft) } : entry,
  ]));
  return { ...file, templates };
}

/**
 * What is in the file. `foreign`: it comes from a newer version —
 * then this build neither reads it nor touches it.
 */
async function readDraftsFile(vaultId: string): Promise<{ drafts: Record<string, unknown>; foreign: boolean }> {
  try {
    const read = await invoke<VaultFileRead>('read_vault_drafts', { vaultId });
    if (read.kind !== 'found') return { drafts: {}, foreign: false };
    const parsed: unknown = JSON.parse(read.contents);
    if (!isRecord(parsed)) return { drafts: {}, foreign: false };
    if (parsed.version === DRAFTS_VERSION || parsed.version === 2) return { drafts: parsed, foreign: false };
    if (parsed.version === 1) return { drafts: await withTemplateTagIds(parsed), foreign: false };
    return { drafts: {}, foreign: typeof parsed.version === 'number' && parsed.version > DRAFTS_VERSION };
  } catch (err) {
    console.warn('[drafts] could not read drafts', err);
    return { drafts: {}, foreign: false };
  }
}

/**
 * The drafts of the vault that is being opened right now: what a crash left
 * behind then shows up again with the `UnsavedDot` in the lists, and
 * the page continues there. Those of the previous vault only leave
 * memory — their file stays, it belongs to that vault.
 *
 * One after another, never side by side: two runs overtaking each other (the
 * double effect in dev mode) would otherwise write one's state over the
 * file while the other is still reading it.
 */
export function restoreDrafts(vaultId: string): Promise<void> {
  restoring = restoring.then(async () => {
    await detachDrafts();
    const file = await readDraftsFile(vaultId);
    hydrating = true;
    try {
      for (const { kind, store, normalize } of stores) {
        store.setState({ drafts: readKind(file.drafts[kind], normalize) });
      }
    } finally {
      hydrating = false;
    }
    if (file.foreign) {
      // Without `draftVaultId` nothing is written: the drafts of the newer
      // version stay put, new ones live only in memory in this session.
      console.warn('[drafts] drafts.json was written by a newer version, leaving it alone');
      return;
    }
    draftVaultId = vaultId;
  });
  return restoring;
}

/**
 * Take the drafts out of memory without touching their file — before the
 * vault is switched or removed. Whatever is still pending is written first.
 */
export async function detachDrafts(): Promise<void> {
  await flushDrafts();
  draftVaultId = null;
  for (const { store } of stores) store.setState({ drafts: {} });
}

/* ---------------- Stores ---------------- */

/**
 * The unsaved drafts of the pages that save only with "Done" —
 * custom blocks, templates and the lexicon's languages, one store each. In the store rather than in the view,
 * because MainArea unmounts the view when switching to another module — an
 * open tab would otherwise silently lose its work. The lists read their
 * `UnsavedDot` from it.
 */
function createDraftStore<T>(
  kind: DraftKind,
  normalize: Normalize<T>,
  /** Whether a view of this kind is the page that edits — a language also has a read view, which holds nothing. */
  edits: (view: ActiveView) => boolean = () => true,
): DraftStore<T> {
  const store = create<DraftState<T>>((set) => ({
    drafts: {},
    saveDraft: (id, entry) => set((s) => ({ drafts: { ...s.drafts, [id]: entry } })),
    clearDraft: (id) => set((s) => {
      if (!(id in s.drafts)) return s;
      const { [id]: _removed, ...rest } = s.drafts;
      return { drafts: rest };
    }),
    clearAll: () => set({ drafts: {} }),
  }));
  store.subscribe(schedulePersist);
  stores.push({ kind, store: store as DraftStore<unknown>, normalize });
  // For background tabs: a draft means unsaved changes (`leaveGuardStore`).
  registerEditProbe((view) => view.type === kind && !!view.id && edits(view) && view.id in store.getState().drafts);
  return store;
}

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

export const useBlockDraftStore = createDraftStore<DefinitionDraft>('blocks', (raw) => ({
  name: text(raw.name),
  icon: text(raw.icon),
  elements: parseDefinitionElements(raw.elements),
  display: parseDefinitionDisplay(raw.display),
}));

const stringIds = (value: unknown) => (Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : []);

/** A draft written before the field existed (or of another shape) has no changes. */
function categoryChanges(raw: unknown): TemplateCategoryChanges {
  return isRecord(raw) ? { add: stringIds(raw.add), remove: stringIds(raw.remove) } : { add: [], remove: [] };
}

const records = (value: unknown) => (Array.isArray(value) ? value.filter(isRecord) : []);

export const useTemplateDraftStore = createDraftStore<TemplateDraft>('templates', (raw) => ({
  name: text(raw.name),
  icon: text(raw.icon),
  title: text(raw.title),
  content: text(raw.content),
  tags: Array.isArray(raw.tags) ? raw.tags.filter((tag): tag is string => typeof tag === 'string') : [],
  tasks: records(raw.tasks)
    .filter((task) => typeof task.id === 'string' && typeof task.title === 'string')
    .map((task) => ({ id: text(task.id), title: text(task.title) })),
  categories: categoryChanges(raw.categories),
}));

export const useLanguageDraftStore = createDraftStore<LanguageDraft>('lexicon', (raw) => ({
  name: text(raw.name),
  icon: text(raw.icon),
  alphabet: records(raw.alphabet).map((pair) => ({ from: text(pair.from), to: text(pair.to) })),
  words: records(raw.words)
    // The same harmless-id check the draft ids pass, whatever the kind.
    .filter((word) => isDefinitionId(word.id))
    .map((word) => ({
      id: text(word.id), term: text(word.term), translation: text(word.translation),
      pronunciation: text(word.pronunciation), note: text(word.note),
    })),
}), (view) => view.mode === 'edit');

/**
 * Every stored file name an open draft holds — an icon chosen there, a picture
 * in a template draft's blocks. Such a file exists before any row names it,
 * so the storage cleanup has to count it as used, or "Done" would save a
 * draft pointing at a file that is gone.
 */
export function fileNamesHeldByDrafts(): Set<string> {
  const names = new Set<string>();
  for (const { store } of stores) {
    for (const entry of Object.values(store.getState().drafts)) {
      for (const name of storedImageNamesIn(JSON.stringify([entry.base, entry.draft]))) names.add(name);
    }
  }
  return names;
}

/** Empty all draft lists, including the persisted ones — see `clearAll`. */
export function clearAllDrafts(): void {
  for (const { store } of stores) store.getState().clearAll();
}
