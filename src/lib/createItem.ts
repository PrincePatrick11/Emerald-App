import i18n from '../i18n';
import { entryBlockSummary } from './blocks/entrySummary';
import { useBlockDefinitionStore } from '../store/blockDefinitionStore';
import { useEntryStore } from '../store/entryStore';
import { confirmLeave } from '../store/leaveGuardStore';
import { useLexiconStore } from '../store/lexiconStore';
import { useTemplateStore } from '../store/templateStore';
import { forgetTemplateTasks } from '../store/templateTasks';
import { useUIStore } from '../store/uiStore';
import { getFocusedArea, isInEdit, setAreaView, useTabStore } from '../store/tabStore';
import { useCategoryStore } from '../store/categoryStore';
import { viewById, viewOrStart, useViewStore } from '../store/viewStore';
import { entryView, taskView, valueCatalogOf } from '../store/entryViews';
import { useTaskStore } from '../store/taskStore';
import type { ActiveView } from '../types';
import type { CreatableViewId } from './modules';
import { entrySections, filterCanMatch, firstCategoryOf, firstTagOf, mainSection, showsEverything, startViewOf } from './views';
import { useTagStore } from '../store/tagStore';
import { localIsoDay } from './helpers';

/**
 * The collection view that should open its own "New" — the category dialog,
 * the tag row, the picture dialog, the symbol drawing window — because the plus asked for it. Those views
 * create in their own form, so the plus only opens the view and the form; the
 * view takes this once, by the very `ActiveView` the plus navigated to —
 * compared by identity, since `setActiveView` stores the object it is given
 * and every navigation makes a new one. One-shot and not on `ActiveView`, because
 * a tab keeps its view: coming back to the tab would open the form a second time.
 */
let newFormFor: ActiveView | null = null;

export function takeNewForm(view: ActiveView): boolean {
  if (newFormFor !== view) return false;
  newFormFor = null;
  return true;
}

function requestNewForm(type: 'categories' | 'tags' | 'images' | 'symbols'): () => Promise<ActiveView> {
  return async () => {
    newFormFor = { type };
    return newFormFor;
  };
}

/**
 * Where a new entry opens: for editing — unless its template brought a block
 * that locks the entry (a loaded sigil), which can only be read until it is lifted.
 */
function newEntryView(savedView: string | undefined, entry: { id: string; content: string; created_at: string }): ActiveView {
  if (!entryBlockSummary(entry).effects.lockEntry) return { ...entryView(entry.id, savedView, 'edit'), isNew: true };
  // No edit follows that could take the template back.
  forgetTemplateTasks(entry.id);
  return entryView(entry.id, savedView, 'view');
}

/** The entries section a new entry is made for: `sectionId`'s, else the view's first. */
function startSectionOf(viewId: string | undefined, sectionId?: string) {
  const savedView = viewOrStart(useViewStore.getState().savedViews, viewId);
  if (!savedView) return undefined;
  return (sectionId && entrySections(savedView).find((section) => section.id === sectionId)) || mainSection(savedView);
}

/**
 * The category a new entry created in a view starts in: the first one
 * of the view's filter that is live — the Journal for the journal. On a page
 * of several sections, of the section it is made in (`sectionId`).
 * `null` if there is none (the view filters by no category, or is gone).
 */
export function startCategoryOf(viewId: string | undefined, sectionId?: string): string | null {
  const live = new Set(useCategoryStore.getState().categories.map((c) => c.id));
  return firstCategoryOf(startSectionOf(viewId, sectionId), live);
}

/** The tags a new entry created in a view starts with: the first live one of its (section's) filter. */
export function startTagsOf(viewId: string | undefined, sectionId?: string): string[] {
  const live = new Set(useTagStore.getState().tags.map((t) => t.id));
  const tag = firstTagOf(startSectionOf(viewId, sectionId), live);
  return tag ? [tag] : [];
}

/**
 * The view a new entry made in `viewId` opens in: that one — unless its
 * filter names only categories or tags that are gone, or a block value no
 * longer offered (`filterCanMatch`). Such a view shows
 * nothing, so the entry would not appear in it: it opens in a view that
 * shows every entry — the start view if it does, else the first such.
 */
export function viewShowing(viewId: string): string | undefined {
  const { savedViews } = useViewStore.getState();
  const savedView = viewById(savedViews, viewId);
  const { offers } = valueCatalogOf(useBlockDefinitionStore.getState().definitions, useEntryStore.getState().entries);
  const live = {
    categories: new Set(useCategoryStore.getState().categories.map((c) => c.id)),
    tags: new Set(useTagStore.getState().tags.map((tag) => tag.id)),
    values: { offers, today: localIsoDay() },
  };
  // A page of several sections shows the entry if one of them does.
  if (!savedView || entrySections(savedView).some((section) => filterCanMatch(section.filter, live))) return viewId;
  const start = startViewOf(savedViews);
  if (start && showsEverything(mainSection(start), offers)) return start.id;
  return savedViews.find((d) => showsEverything(mainSection(d), offers))?.id ?? start?.id;
}

/**
 * A new entry in the view `viewId` — in `categoryId` if given, else
 * in its first category, and with the first tag of its filter. It opens on the
 * entry page inside that view (`viewShowing`).
 */
async function createInView(viewId: string, categoryId?: string, sectionId?: string): Promise<ActiveView> {
  const entry = await useEntryStore.getState().createEntry({
    categoryId: categoryId ?? startCategoryOf(viewId, sectionId),
    tagIds: startTagsOf(viewId, sectionId),
  });
  return newEntryView(viewShowing(viewId), entry);
}

/** Creates the item and returns where it opens. */
const creators: Record<CreatableViewId, (categoryId?: string) => Promise<ActiveView>> = {
  tasks: async (categoryId) => {
    const task = await useTaskStore.getState().createTask({ category_id: categoryId ?? null });
    return { ...taskView(task.id, 'edit'), isNew: true };
  },
  lexicon: async () => {
    const language = await useLexiconStore.getState().createLanguage(i18n.t('lexicon.defaultName'));
    return { type: 'lexicon', id: language.id, mode: 'edit', isNew: true };
  },
  templates: async () => {
    const template = await useTemplateStore.getState().createTemplate(i18n.t('templates.defaultName'));
    return { type: 'templates', id: template.id, isNew: true };
  },
  blocks: async () => {
    const definition = await useBlockDefinitionStore.getState().createDefinition(i18n.t('blocks.library.defaultName'));
    return { type: 'blocks', id: definition.id, isNew: true };
  },
  categories: requestNewForm('categories'),
  tags: requestNewForm('tags'),
  images: requestNewForm('images'),
  symbols: requestNewForm('symbols'),
};

/**
 * "New …": creates an item of this view and opens it, for the rail's plus and the
 * views' own buttons. Categories, tags, images and symbols only open their
 * view with its own form (`takeNewForm`): the category dialog, …
 *
 * The question about an open edit comes first. `setActiveView` would ask too, but
 * only after the creating: "Keep editing" would leave an unasked-for item behind.
 * The same goes for a page locked by a running write, where it drops the navigation.
 */
export async function createItem(view: CreatableViewId, options: { categoryId?: string; areaId?: string } = {}): Promise<void> {
  // Where one works now, or the area the caller named: a click elsewhere while creating does not move it.
  const areaId = options.areaId ?? getFocusedArea();
  if (useUIStore.getState().editLocked || !(await confirmLeave(areaId))) return;
  const target = await creators[view](options.categoryId);
  setAreaView(areaId, target, { focus: true });
}

/** "New entry" in a view: the rail's plus, its own button, its category headers' and its sections' "+". */
export async function createEntryIn(viewId: string, options: { categoryId?: string; sectionId?: string; areaId?: string } = {}): Promise<void> {
  const areaId = options.areaId ?? getFocusedArea();
  if (useUIStore.getState().editLocked || !(await confirmLeave(areaId))) return;
  const target = await createInView(viewId, options.categoryId, options.sectionId);
  setAreaView(areaId, target, { focus: true });
  // The area was closed meanwhile: no edit starts that could take the template back.
  if (target.id && !isInEdit(useTabStore.getState(), 'entry', target.id)) forgetTemplateTasks(target.id);
}
