import {
  useCallback, useEffect, useMemo, useRef, useState,
  type MouseEvent, type MutableRefObject, type PointerEvent, type ReactNode,
} from 'react';
import { Reorder, useDragControls } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { CopyPlus, Plus, Puzzle } from 'lucide-react';
import ContextMenu, { type ContextMenuAction } from '../ui/ContextMenu';
import {
  appendEntryLink, editorHas, findEntryLinkPos, removeEntryLink, revealEntryLink, TextEditorHostContext, useTextEditorHost,
} from '../editors/text';
import {
  APPEND_ENTRY_LINK_EVENT, REMOVE_ENTRY_LINK_EVENT, REVEAL_ENTRY_LINK_EVENT, subscribeEntryLinkRequest,
  type EntryLinkRequest,
} from '../../lib/links';
import { internalLinkBlockHtml, toInternalLinkChip } from '../../lib/internalLinkHtml';
import { generateId, localIsoDay } from '../../lib/helpers';
import { editorSavesSuspended } from '../../lib/editorLock';
import { REORDER_SPRING } from '../../lib/motion';
import { flashReveal, scrollIntoViewCentered } from '../../lib/reveal';
import { createTextBlock, neutralizeSectionTags, parseBlocks, serializeBlocks } from '../../lib/blocks/blockHtml';
import {
  blockCountsLinks, blockReadState, blockSettingsOf, blockTextEditors, blockWithoutLink, entryEffects, isOutOfText, resolveBlockType,
  upgradeBlock, withDuplicatedBlock, type BlockTypeDef,
} from '../../lib/blocks/blockTypes';
import type { BlockSettingDef, BlockSettingValue } from '../../lib/blocks/blockType';
import { blockLinksTo } from '../../lib/blocks/blockRefs';
import { blockContext, readBlockSettings, textEditorKey, withBlockSetting } from '../../lib/blocks/toolkit';
import { findEntry, useEntryStore } from '../../store/entryStore';
import { createFromPreset } from '../../lib/blocks/presets';
import { useBlockDefinitionStore } from '../../store/blockDefinitionStore';
import { blockDisplayOf, blockDisplaySettingsOf } from '../../lib/blocks/display';
import {
  blockIcon, blockLabel, blockTitleAttrValue, blockTypeLabel, customBlockTitle, hiddenAttrValue, isBlockHidden, withBlockAttr,
} from '../../lib/blocks/blockAttrs';
import { BLOCK_ATTR, type BlockAttrName, type BlockInstance } from '../../lib/blocks/types';
import { useBlockSessionStore, type BlockStackApi } from '../../store/blockSessionStore';
import { useTemplateNoticeStore } from '../../store/templateStore';
import { useAreaId } from '../layout/areas/AreaContext';
import { getAreaView, setAreaView } from '../../store/tabStore';
import { startTagsOf } from '../../lib/createItem';
import { applyTemplateFields, undoTemplateFields } from '../../store/templateApply';
import { areBlocksEmpty, instantiateTemplateBlocks, isTextBlockEmpty, type Template } from '../../lib/blocks/templates';
import TemplateInsertion, { type TemplateTarget } from '../templates/TemplateInsertion';
import { BLOCK_VIEWS } from './blockViews';
import { BlockStackContext, type BlockActionHandler, type BlockStackContextValue } from './blockStackContext';
import { addBlockActions, commonBlockActions, typeBlockActions } from './blockActions';
import BlockFrame from './BlockFrame';
import BlockSettingsField from './BlockSettingsField';
import { BLOCK_SIDEBAR_VIEWS } from './blockSidebarViews';
import { blockPlacement } from '../../lib/blocks/placement';
import UnreadableBlock from './UnreadableBlock';
import BlockErrorBoundary from './BlockErrorBoundary';

interface BlockStackProps {
  /** The entry the stack belongs to; the sidebar only serves the matching session. */
  entryId: string;
  /**
   * Only the INITIAL VALUE, as with TextEditor: the stack is uncontrolled
   * afterwards. The views remount it via `key` when another
   * entry is loaded or Cancel is pressed.
   */
  initialContent: string;
  isEditing: boolean;
  /** Placeholder of the first text block: the module-specific text. */
  placeholder: string;
  /**
   * The complete serialised content after every change (→ `useEntryEditor.handleContentChange`).
   * Saving writes only the blocks that changed as rows (`planBlockWrite` in
   * `lib/blockStore.ts`); every section carries its block ID, so the store can tell.
   */
  onChange: (content: string) => void;
  /**
   * Read mode: save a permitted change (tick a checklist, yes/no) immediately;
   * the autosave of `useEntryEditor` only runs while editing.
   * If the prop is absent, read mode stays read-only.
   */
  onReadModeChange?: (content: string) => void | Promise<unknown>;
  /**
   * Entry type and category: with them the stack offers templates when
   * editing (picker, suggestions in an empty entry, notice after the
   * automatic default). A template's own page leaves it out.
   */
  templateTarget?: TemplateTarget;
}

const REVEAL_CLASS = 'block-stack-item--revealed';
/** Must match the duration of `block-reveal` in index.css. */
const REVEAL_MS = 1600;

/**
 * The content of an entry as a stack of blocks, for reading and editing.
 *
 * It is the text editors' host (`useTextEditorHost`: toolbar, link picker,
 * chip navigation, drops) and the one point of contact for the sidebar's link
 * requests, which also reach link fields. The sidebar's block
 * management serves it via `blockSessionStore`.
 *
 * Text input changes no React state: the new HTML lands in `blocksRef`
 * and goes serialised to `onChange`. It only becomes state on
 * structural changes (add, remove, move, attributes), so that
 * not every keystroke re-renders the whole stack. `blocks[i].html` in
 * state is therefore only the state at the last structural change; the live
 * state is in the ref (and in the editor).
 */
export default function BlockStack({
  entryId, initialContent, isEditing, placeholder, onChange, onReadModeChange, templateTarget,
}: BlockStackProps) {
  const { t } = useTranslation();
  const areaId = useAreaId();

  const [blocks, setBlocks] = useState<BlockInstance[]>(() => blocksFromContent(initialContent));
  const blocksRef = useRef(blocks);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const stackRef = useRef<HTMLDivElement>(null);
  /** New per mount: the sidebar's state (selection, menus) belongs to this mount only. */
  const [sessionId] = useState(generateId);
  // Every change dismisses the "Template applied" notice; Undo would otherwise
  // also empty whatever arose afterwards.
  const emit = useCallback(() => {
    useTemplateNoticeStore.getState().dismiss(entryId);
    onChangeRef.current(serializeBlocks(blocksRef.current));
  }, [entryId]);

  const commit = useCallback((next: BlockInstance[]) => {
    blocksRef.current = next;
    setBlocks(next);
    emit();
  }, [emit]);

  const updateHtml = useCallback((id: string, rawHtml: string) => {
    const html = neutralizeSectionTags(rawHtml);
    const current = blocksRef.current.find((b) => b.id === id);
    // The same state is not a change (for instance toggling between reading and
    // editing); it should neither save nor close the template notice.
    if (current?.html === html) return;
    blocksRef.current = blocksRef.current.map((b) => (b.id === id ? { ...b, html } : b));
    emit();
  }, [emit]);

  // A safeguard nothing relies on: on a mode switch pull the state to
  // the ref state. The tree stays the same (see BlockFrame); if
  // something does get remounted, it sees the most recently typed HTML.
  useEffect(() => {
    setBlocks(blocksRef.current);
    // In read mode the content may have changed from outside (useExternalContentReset).
  }, [isEditing]);

  /** The block whose title is being set in place (a double click on its name). */
  const [renamingId, setRenamingId] = useState<string | null>(null);

  /** While editing: the block being worked on — pressed or focused last —, on its surface with its whole header (`BlockFrame`). */
  const [activeId, setActiveId] = useState<string | null>(null);

  // A selection, a title being set and the block worked on belong to one edit: the next one starts without.
  useEffect(() => {
    if (isEditing) return;
    setRenamingId(null);
    setActiveId(null);
    const { selection, select } = useBlockSessionStore.getState();
    if (selection?.sessionId === sessionId) select(null);
  }, [isEditing, sessionId]);

  useActiveBlockRelease(isEditing && activeId !== null, stackRef, () => setActiveId(null));

  const resetEpoch = useExternalContentReset(initialContent, isEditing, blocksRef, setBlocks, onChangeRef);

  // What the blocks do to the entry (a loaded sigil: locked, concealed); all blocks see the same state.
  const effects = useMemo(() => entryEffects(blocks, { today: localIsoDay() }), [blocks]);

  const definitions = useBlockDefinitionStore((s) => s.definitions);

  const textHost = useTextEditorHost({
    isEditing,
    getOrder: () => textEditorKeys(blocksRef.current),
    getContainer: () => stackRef.current,
  });
  const { orderedEditors, targetEditor, focusOnMount } = textHost;

  // Where the blocks are: the entry and its date (none on a template's page).
  const createdAt = useEntryStore((s) => findEntry(s.entries, entryId)?.created_at);
  const blockCtx = useMemo(
    () => blockContext(createdAt ? { id: entryId, created_at: createdAt } : null),
    [entryId, createdAt],
  );

  // How the mounted views carry out their types' actions (`useBlockAction`), by block and action.
  const actionHandlers = useRef(new Map<string, BlockActionHandler>());
  const runAction = (blockId: string, actionId: string) => actionHandlers.current.get(actionKey(blockId, actionId))?.();

  const stackContext = useMemo<BlockStackContextValue>(() => ({
    // Only the first block that is an editor itself (a text block) carries the
    // page's placeholder ("Begin your record…"); further ones get a neutral one.
    placeholderFor: (blockId) =>
      blocksRef.current.find((b) => blockTextEditors(b).includes(''))?.id === blockId
        ? placeholder
        : t('blocks.types.text.placeholder'),
    registerAction: (blockId, actionId, handler) => {
      const key = actionKey(blockId, actionId);
      actionHandlers.current.set(key, handler);
      return () => {
        if (actionHandlers.current.get(key) === handler) actionHandlers.current.delete(key);
      };
    },
  }), [placeholder, t]);

  /* ---------------- Link requests from the sidebar ---------------- */

  // "Linked entries" lists only the links of blocks that count them (a hidden
  // block only where its type says so, `blockCountsLinks`); adding, removing
  // and jumping act on the same blocks, never on one the list passes over.
  const linkingEditor = useCallback((): ((key: string) => boolean) => {
    const keys = new Set(textEditorKeys(blocksRef.current.filter(blockCountsLinks)));
    return (key) => keys.has(key);
  }, []);
  const linkingEditors = useCallback(() => orderedEditors(linkingEditor()), [orderedEditors, linkingEditor]);

  /**
   * Append a link, unless it is already somewhere in the entry. The target is
   * the editor the registry picks; if there is no text block at all, one is
   * created with the link as its content.
   */
  const appendLinkOnce = useCallback((item: EntryLinkRequest) => {
    if (linkingEditors().some((ed) => findEntryLinkPos(ed.state.doc, item) !== null)) return;
    const target = targetEditor(linkingEditor());
    if (target && editorHas(target, 'internalLink')) {
      appendEntryLink(target, item);
      return;
    }
    commit([...blocksRef.current, createTextBlock(
      internalLinkBlockHtml(toInternalLinkChip(item), item.categoryLabel ?? '', { separator: false }),
    )]);
  }, [linkingEditors, linkingEditor, targetEditor, commit]);

  /**
   * Links outside a mounted text editor (a link field, a sigil's charging technique) — by the blocks'
   * references, as "Linked entries" lists them (`blockLinksTo`). Jumping goes
   * to the first block that links to `target`; removing takes the link out of
   * the first block whose type can (`withoutLink`) — a block linking without
   * one (a block this app cannot read) is passed over.
   */
  const findBlockLink = useCallback((target: { id: string }) =>
    blocksRef.current.find((b) => blockCountsLinks(b) && blockLinksTo(b, target.id)) ?? null, []);
  const removeBlockLink = useCallback((target: { id: string }) => {
    for (const block of blocksRef.current.filter(blockCountsLinks)) {
      const next = blockWithoutLink(block, target.id, t);
      if (next === block) continue;
      apiRef.current.update(block.id, next);
      return true;
    }
    return false;
  }, [t]);

  // Appending and removing from the links field, edit mode only. If
  // the acknowledgement is missing, the field knows its click went nowhere.
  useEffect(() => {
    if (!isEditing) return;
    const off = [
      subscribeEntryLinkRequest(APPEND_ENTRY_LINK_EVENT, (item) => {
        appendLinkOnce(item);
        return true;
      }, areaId),
      subscribeEntryLinkRequest(REMOVE_ENTRY_LINK_EVENT, (target) => {
        if (linkingEditors().some((ed) => removeEntryLink(ed, target))) return true;
        return removeBlockLink(target);
      }, areaId),
    ];
    return () => off.forEach((fn) => fn());
  }, [isEditing, linkingEditors, appendLinkOnce, removeBlockLink, areaId]);

  // Click on a chip in the links field → jump to the spot. Also in
  // read mode, where it is the normal case. The first text editor with the
  // link wins; else the first block that links to it.
  useEffect(() => subscribeEntryLinkRequest(
    REVEAL_ENTRY_LINK_EVENT,
    (target) => {
      if (linkingEditors().some((ed) => revealEntryLink(ed, target))) return true;
      const hit = findBlockLink(target);
      if (!hit) return false;
      apiRef.current.reveal(hit.id);
      return true;
    },
    areaId,
  ), [linkingEditors, findBlockLink, areaId]);

  /* ---------------- Structural changes ---------------- */

  const [menu, setMenu] = useState<{ x: number; y: number; actions: ContextMenuAction[]; focusFirst?: boolean } | null>(null);

  /**
   * A block that arose by a gesture (add, duplicate) is selected in the
   * properties window, its settings expanded, and is scrolled to and highlighted once it
   * has rendered.
   */
  const pendingRevealRef = useRef<string | null>(null);
  const selectNew = (id: string) => {
    useBlockSessionStore.getState().select({ sessionId, blockId: id, revealInSidebar: true });
    setActiveId(id);
    pendingRevealRef.current = id;
  };
  useEffect(() => {
    const id = pendingRevealRef.current;
    if (id === null) return;
    pendingRevealRef.current = null;
    apiRef.current.reveal(id);
  }, [blocks]);

  const insertAt = (index: number, presetId: string) => {
    const block = createFromPreset(presetId, definitions, t);
    if (!block) return;
    if (blockTextEditors(block).includes('')) focusOnMount(block.id);
    const next = [...blocksRef.current];
    next.splice(index, 0, block);
    commit(next);
    selectNew(block.id);
  };

  const duplicate = (id: string) => {
    if (!blocksRef.current.some((b) => b.id === id)) return;
    const id2 = generateId();
    // Each type says how it copies (a charged sigil stays charged). The sidebar passes through here as well.
    commit(withDuplicatedBlock(blocksRef.current, id, id2));
    selectNew(id2);
  };

  const remove = (id: string) => commit(blocksRef.current.filter((b) => b.id !== id));

  const reorder = (ids: string[]) => {
    const current = blocksRef.current;
    const byId = new Map(current.map((b) => [b.id, b]));
    // Only accept a genuine reorder. If a structural change lands during a drag
    // (a link from the sidebar creates a block), the drag's ID list
    // no longer fits; accepting it would mean silently losing a
    // block.
    if (ids.length !== current.length || ids.some((id) => !byId.has(id))) return;
    commit(ids.map((id) => byId.get(id)!));
  };

  const setAttr = (id: string, name: BlockAttrName, value: string | null) => {
    const block = blocksRef.current.find((b) => b.id === id);
    // Unchanged value (Enter on an unchanged title): no commit,
    // hence no autosave and no re-render either.
    if (!block || (block.attrs[name] ?? null) === value) return;
    commit(blocksRef.current.map((b) => (b.id === id ? withBlockAttr(b, name, value) : b)));
  };

  /** Replace the whole block (field block, sidebar section). */
  const updateBlock = (id: string, next: BlockInstance) => {
    if (next.id !== id) return;
    commit(blocksRef.current.map((b) => (b.id === id ? next : b)));
  };

  /**
   * Read mode: save a permitted change immediately. `updateBlock` reports it
   * ALSO to `onChange`, so that the view's content mirror knows it; otherwise
   * "Done" after a later edit without changes would write back the state from
   * before the tick.
   *
   * Like the autosave, not while saving is suspended (a backup import
   * is currently replacing the vault). The store updates are serialised per entry:
   * quick clicks land in order, the last state wins.
   */
  const onReadModeChangeRef = useRef(onReadModeChange);
  onReadModeChangeRef.current = onReadModeChange;
  const persistRead = (id: string, next: BlockInstance) => {
    const save = onReadModeChangeRef.current;
    if (!save || editorSavesSuspended()) return;
    updateBlock(id, next);
    void Promise.resolve(save(serializeBlocks(blocksRef.current)))
      .catch((e: unknown) => console.error('[BlockStack] read-mode save failed:', e));
  };

  const reveal = (id: string) => {
    const el = stackRef.current?.querySelector<HTMLElement>(`[data-block-item="${CSS.escape(id)}"]`);
    if (!el) return;
    el.toggleAttribute('data-reveal-first', isFirstVisibleItem(el));
    scrollIntoViewCentered(el);
    flashReveal(el, REVEAL_CLASS, REVEAL_MS);
  };

  /* ---------------- Templates ---------------- */

  const [templatePickerOpen, setTemplatePickerOpen] = useState(false);

  /**
   * Insert a template: its blocks go below the content (an empty stack is
   * replaced), like any block change through the editor. Title and tags go
   * through the entry's store, as from the properties sidebar; Cancel rolls
   * everything back.
   */
  const applyTemplate = (template: Template) => {
    if (!templateTarget || !isEditing) return;
    const added = instantiateTemplateBlocks(template);
    const next = areBlocksEmpty(blocksRef.current) ? added : [...blocksRef.current, ...added];
    commit(next.length > 0 ? next : [createTextBlock()]);
    const { flush } = templateTarget;
    // Save the deferred input first: title and tags are checked against the store.
    void flush()
      .then(() => applyTemplateFields(entryId, template))
      .then(() => {
        // A block that locks the entry (a loaded sigil) ends the edit: the entry can only be read until it is lifted.
        if (!entryEffects(blocksRef.current, { today: localIsoDay() }).lockEntry) return;
        const activeView = getAreaView(areaId);
        if (activeView.id === entryId) setAreaView(areaId, { ...activeView, mode: 'view', isNew: undefined });
      })
      .catch((e: unknown) => console.error('[BlockStack] applying template fields failed:', e));
  };

  /** Undo after the automatic insertion: empty stack, title and tags of the template reverted. */
  const undoTemplate = (template: Template) => {
    if (!templateTarget) return;
    commit([createTextBlock()]);
    // The view's start tag was there before the template: Undo leaves it.
    const view = getAreaView(areaId);
    const keep = view.type === 'entry' && view.id === entryId ? startTagsOf(view.savedView) : [];
    const { flush } = templateTarget;
    void flush()
      .then(() => undoTemplateFields(entryId, template, keep))
      .catch((e: unknown) => console.error('[BlockStack] undoing template fields failed:', e));
  };

  // The notice belongs to the editing session in which the template arrived; "Done" or
  // Cancel settle it. One that belongs to another entry was
  // left behind there (switched away while editing) and expires as soon as another
  // entry is edited; clearing it on teardown would not work, since the
  // StrictMode double mount would take it away from a freshly created entry again.
  useEffect(() => {
    const notices = useTemplateNoticeStore.getState();
    if (!isEditing) notices.dismiss(entryId);
    else if (templateTarget && notices.notice && notices.notice.entryId !== entryId) notices.dismiss(notices.notice.entryId);
  }, [isEditing, entryId, templateTarget]);

  /* ---------------- Session for the sidebar ---------------- */

  /** Into the live block: a setting must not write back a text block's HTML from the last structural change.
   *  The active option clicked again is no change: no save, and the template notice stays. */
  const setSetting = (id: string, def: BlockSettingDef, value: BlockSettingValue) => {
    const live = blocksRef.current.find((b) => b.id === id);
    if (live && readBlockSettings(live, [def])[def.key] !== value) updateBlock(id, withBlockSetting(live, def, value));
  };

  // The handles change on every render (they read the current closure); the
  // sidebar gets a stable object that forwards to the latest ones.
  // Stable means: `clear` on unmount recognises "its" session.
  // After teardown it forwards nothing any more; a stale call would otherwise
  // arrive via `onChange` in the entry that is now open.
  const apiRef = useRef<BlockStackApi>(null!);
  apiRef.current = {
    insert: insertAt, duplicate, remove, reorder, setAttr, update: updateBlock, setSetting, reveal, runAction,
    liveBlocks: () => blocksRef.current,
  };
  const mountedRef = useRef(false);
  const api = useMemo<BlockStackApi>(() => {
    const live = () => (mountedRef.current ? apiRef.current : null);
    return {
      insert: (index, type) => live()?.insert(index, type),
      duplicate: (id) => live()?.duplicate(id),
      remove: (id) => live()?.remove(id),
      reorder: (ids) => live()?.reorder(ids),
      setAttr: (id, name, value) => live()?.setAttr(id, name, value),
      update: (id, next) => live()?.update(id, next),
      setSetting: (id, def, value) => live()?.setSetting(id, def, value),
      reveal: (id) => live()?.reveal(id),
      runAction: (id, actionId) => live()?.runAction(id, actionId),
      liveBlocks: () => live()?.liveBlocks() ?? [],
    };
  }, []);
  useEffect(() => {
    useBlockSessionStore.getState().publish(areaId, { sessionId, entryId, blocks, isEditing, api });
  }, [areaId, sessionId, entryId, blocks, isEditing, api]);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      useBlockSessionStore.getState().clear(areaId, api);
    };
  }, [areaId, api]);

  /* ---------------- Menus and presentation ---------------- */

  /** "Add block" for a block at `index`: at the pointer, or — opened by Enter or Space (`detail` 0) — below the button, its first entry focused. */
  const openAddMenu = (e: MouseEvent<HTMLElement>, index: number) => {
    const keyboard = e.detail === 0;
    const box = e.currentTarget.getBoundingClientRect();
    setMenu({
      x: keyboard ? box.left : e.clientX,
      y: keyboard ? box.bottom : e.clientY,
      focusFirst: keyboard,
      actions: addBlockActions(t, (presetId) => insertAt(index, presetId), definitions),
    });
  };

  /** A block's menu (a right click on it): its type's actions, Duplicate and Remove. */
  const openBlockMenu = (at: { x: number; y: number }, keyboard: boolean, block: BlockInstance, meta: BlockTypeDef | undefined) => {
    setMenu({
      x: at.x,
      y: at.y,
      focusFirst: keyboard,
      actions: [
        ...typeBlockActions(t, block, (actionId) => runAction(block.id, actionId)),
        ...commonBlockActions(t, meta, {
          duplicate: () => duplicate(block.id),
          remove: () => remove(block.id),
        }),
      // A line between the sections and before Remove, none above the first entry.
      ].map((action, i, all) => ({ ...action, separator: i > 0 && (action.separator || i === all.length - 1) })),
    });
  };

  /**
   * A block's settings field (its header's "Settings"): its type's settings,
   * what the type brings to the properties' block list, its display choices —
   * all written into the live block — and "Remove block".
   */
  const renderSettings = (block: BlockInstance, meta: BlockTypeDef | undefined) => (close: () => void) => {
    const displayDefs = blockDisplaySettingsOf(block, meta);
    const settingDefs = blockSettingsOf(block);
    const Edit = meta ? BLOCK_SIDEBAR_VIEWS.get(meta.id)?.Edit : undefined;
    return (
      <BlockSettingsField
        settingDefs={settingDefs}
        displayDefs={displayDefs}
        values={readBlockSettings(block, [...displayDefs, ...settingDefs])}
        onChange={(def, value) => setSetting(block.id, def, value)}
        extra={Edit && (
          <Edit
            block={block}
            setAttr={(name, value) => setAttr(block.id, name, value)}
            update={(next) => updateBlock(block.id, next)}
          />
        )}
        onRemove={() => { close(); remove(block.id); }}
      />
    );
  };

  /** An empty text block disappears in read mode instead of showing blank lines.
   *  From the ref: when switching after "Done" the state lags one render behind. */
  const isEmptyInRead = (blockId: string) => {
    const live = blocksRef.current.find((b) => b.id === blockId);
    return !!live && isTextBlockEmpty(live);
  };

  const renderBody = (block: BlockInstance, meta: BlockTypeDef | undefined) => {
    // A block another one conceals as a whole is not shown (a block conceals its own parts in its view).
    if (effects.concealed.has(block.id)) return null;
    const state = blockReadState(block);
    const View = meta ? BLOCK_VIEWS.get(meta.id) : undefined;
    if (state !== 'readable' || !View) return <UnreadableBlock reason={state === 'broken' ? 'broken' : 'newer'} />;
    return (
      <BlockErrorBoundary block={block}>
        <View
          block={block}
          isEditing={isEditing}
          onHtmlChange={(html) => updateHtml(block.id, html)}
          onBlockChange={(next) => updateBlock(block.id, next)}
          // A locked entry: no change even from read mode — except by the block
          // that locks it, so the lock can be lifted where it was set (unloading).
          onPersist={!isEditing && onReadModeChange && (!effects.lockEntry || effects.lockedBy.has(block.id))
            ? (next) => persistRead(block.id, next)
            : undefined}
          effects={effects}
          context={blockCtx}
        />
      </BlockErrorBoundary>
    );
  };

  // What the text shows: every block while editing; while reading, not the ones kept out of the text.
  const shown = isEditing ? blocks : blocks.filter((b) => !isOutOfText(b));

  /** Why a block stands as a slim line while editing — hidden, or kept out of the text —, or `null`. */
  const slimReason = (block: BlockInstance): string | null => {
    if (isBlockHidden(block)) return t('blocks.slim.hidden');
    if (isOutOfText(block)) return t(blockPlacement(block).inProperties ? 'blocks.slim.onlyProperties' : 'blocks.slim.nowhere');
    return null;
  };

  const stackClass = [
    'block-stack',
    shown.length > 1 && 'block-stack--multi',
    // Reading lays the blocks out as a page, so text can flow beside a figure (index.css).
    !isEditing && 'block-stack--read',
    textHost.dropActive && 'block-stack--drop-target',
  ].filter(Boolean).join(' ');

  return (
    <BlockStackContext.Provider value={stackContext}>
    <TextEditorHostContext.Provider value={textHost.context}>
      {textHost.toolbar}

      {isEditing && templateTarget && (
        <TemplateInsertion
          entryId={entryId}
          pickerOpen={templatePickerOpen}
          onPickerOpenChange={setTemplatePickerOpen}
          apply={applyTemplate}
          undo={undoTemplate}
        />
      )}

      {/* Read and edit mode share the same tree: Reorder.Group is simply
          inert in read mode, because only the handle starts a drag. */}
      <Reorder.Group
        ref={stackRef}
        as="div"
        axis="y"
        values={shown.map((b) => b.id)}
        onReorder={reorder}
        className={stackClass}
      >
        {shown.map((block, index) => {
          const meta = resolveBlockType(block);
          return (
            <StackItem
              key={`${block.id}:${resetEpoch}`}
              id={block.id}
              // The gap below every block but the last: the pointer in it brings up the insertion line.
              insertGap={isEditing && index < shown.length - 1
                ? <InsertGap onInsert={(e) => openAddMenu(e, index + 1)} />
                : null}
            >
              {(startDrag) => (
                <BlockFrame
                  isEditing={isEditing}
                  title={customBlockTitle(block)}
                  name={blockLabel(t, block)}
                  icon={blockIcon(block) ?? Puzzle}
                  typeLabel={blockTypeLabel(t, block)}
                  isText={blockTextEditors(block).includes('')}
                  active={activeId === block.id}
                  onActivate={() => setActiveId(block.id)}
                  slimReason={isEditing ? slimReason(block) : null}
                  hidden={isBlockHidden(block) || (!isEditing && isEmptyInRead(block.id))}
                  display={blockDisplayOf(block, meta)}
                  renaming={renamingId === block.id}
                  onStartRename={() => setRenamingId(block.id)}
                  onRenamed={(title) => {
                    setRenamingId(null);
                    if (title !== undefined) setAttr(block.id, BLOCK_ATTR.title, blockTitleAttrValue(title));
                  }}
                  onToggleHidden={() => setAttr(block.id, BLOCK_ATTR.hidden, hiddenAttrValue(!isBlockHidden(block)))}
                  onDragStart={startDrag}
                  onOpenMenu={(at, keyboard) => openBlockMenu(at, keyboard, block, meta)}
                  settings={renderSettings(block, meta)}
                >
                  {/* Kept out of the text: only reaches here while editing, as a slim line; its settings are in its field. */}
                  {isOutOfText(block) ? null : renderBody(block, meta)}
                </BlockFrame>
              )}
            </StackItem>
          );
        })}
      </Reorder.Group>
      {/* The end of the text while editing: adding a block or a template, quietly, and the word count. */}
      {isEditing && (
        <div className="block-stack-footer">
          <button type="button" className="block-insert-btn" onClick={(e) => openAddMenu(e, blocks.length)}>
            <Plus size={12} />
            <span>{t('blocks.add')}</span>
          </button>
          {templateTarget && (
            <button type="button" className="block-insert-btn" onClick={() => setTemplatePickerOpen(true)}>
              <CopyPlus size={12} />
              <span>{t('templates.insert.button')}</span>
            </button>
          )}
          {textHost.wordCount}
        </div>
      )}

      {menu && <ContextMenu x={menu.x} y={menu.y} actions={menu.actions} focusFirst={menu.focusFirst} onClose={() => setMenu(null)} />}
      {textHost.overlays}
    </TextEditorHostContext.Provider>
    </BlockStackContext.Provider>
  );
}

/**
 * Is nothing visible above this slot of the stack? The first block one can see
 * starts at the scroll area's top edge, which would cut off the flash ring's
 * overhang (`data-reveal-first` in index.css). Hidden and empty blocks before
 * it keep their zero-height slot, so `:first-child` cannot tell. The attribute
 * may stay after the flash; the CSS only reads it together with the flash class.
 */
function isFirstVisibleItem(el: Element): boolean {
  for (let prev = el.previousElementSibling; prev; prev = prev.previousElementSibling) {
    if (prev.getBoundingClientRect().height > 0) return false;
  }
  return true;
}

/** The key of a view's action handler. */
function actionKey(blockId: string, actionId: string): string {
  return `${blockId}\u0000${actionId}`;
}

/**
 * The keys of the stack's text editors in block order — those each block
 * holds (`textEditors`): a text block under its ID, a custom block's text
 * fields under `<block ID>:<key>`.
 */
function textEditorKeys(blocks: BlockInstance[]): string[] {
  return blocks.flatMap((block) => blockTextEditors(block).map((key) => textEditorKey(block.id, key)));
}

/** The blocks of a content, each at its type's data version (`upgradeBlock`); an empty entry gets an empty text block. */
function blocksFromContent(content: string): BlockInstance[] {
  const parsed = parseBlocks(content).map(upgradeBlock);
  return parsed.length > 0 ? parsed : [createTextBlock()];
}

/**
 * Content changed from outside while the entry is being read: "Update
 * all" or "remove from entries" in the blocks view. The
 * stack is uncontrolled and would otherwise only see it after a reload;
 * worse, the view's content mirror would keep the old state, and
 * "Done" after a later edit would write it back.
 *
 * Only a genuine change of the prop counts, never the mode switch: after "Done"
 * the store lags behind briefly. While editing the content belongs to the
 * editor, and what the stack itself wrote (ticking in read mode) is
 * already its state. Supplies an epoch for the keys: a text block reads its
 * HTML only at startup and has to remount.
 */
function useExternalContentReset(
  initialContent: string,
  isEditing: boolean,
  blocksRef: MutableRefObject<BlockInstance[]>,
  setBlocks: (blocks: BlockInstance[]) => void,
  onChangeRef: MutableRefObject<(content: string) => void>,
): number {
  const [epoch, setEpoch] = useState(0);
  const seenRef = useRef(initialContent);
  const isEditingRef = useRef(isEditing);
  isEditingRef.current = isEditing;
  useEffect(() => {
    if (seenRef.current === initialContent) return;
    seenRef.current = initialContent;
    if (isEditingRef.current || initialContent === serializeBlocks(blocksRef.current)) return;
    const next = blocksFromContent(initialContent);
    blocksRef.current = next;
    setBlocks(next);
    setEpoch((n) => n + 1);
    onChangeRef.current(initialContent);
  }, [initialContent, blocksRef, setBlocks, onChangeRef]);
  return epoch;
}

/** A list slot in the stack. Dragging starts only from the block's header or slim line (`BlockFrame`);
 *  otherwise no text could be selected in the text block any more. */
function StackItem({ id, insertGap, children }: {
  id: string;
  /** What lies in the gap below the block (`InsertGap`), taking no room. */
  insertGap: ReactNode;
  children: (startDrag: (e: PointerEvent) => void) => ReactNode;
}) {
  const controls = useDragControls();
  // Only for the look: a dragged block gets an opaque surface (index.css),
  // until it has sprung back into its slot after release. The ref keeps the
  // end of an earlier snap-back from clearing a drag that started again.
  const [dragging, setDragging] = useState(false);
  const draggingRef = useRef(false);
  return (
    <Reorder.Item
      as="div"
      value={id}
      dragListener={false}
      dragControls={controls}
      transition={REORDER_SPRING}
      onDragStart={() => { draggingRef.current = true; setDragging(true); }}
      onDragEnd={() => { draggingRef.current = false; }}
      onDragTransitionEnd={() => { if (!draggingRef.current) setDragging(false); }}
      style={{ position: 'relative' }}
      className={dragging ? 'block-stack-item block-stack-item--dragging' : 'block-stack-item'}
      data-block-item={id}
    >
      {children((e) => controls.start(e))}
      {insertGap}
    </Reorder.Item>
  );
}

/**
 * The gap between two blocks while editing: with the pointer in it (or the
 * focus on its button) a line appears across, "+ Block" in its middle, which
 * opens "Add block" for a block right there. Lies over the gap and takes no room.
 */
function InsertGap({ onInsert }: { onInsert: (e: MouseEvent<HTMLElement>) => void }) {
  const { t } = useTranslation();
  return (
    <div className="block-insert-gap">
      <span className="block-insert-gap-line" aria-hidden="true" />
      <button type="button" className="block-insert-gap-pill" onClick={onInsert} aria-label={t('blocks.insertHere')}>
        <Plus size={12} />
        <span>{t('blocks.insertPill')}</span>
      </button>
      <span className="block-insert-gap-line" aria-hidden="true" />
    </div>
  );
}

/**
 * Lets go of the block being worked on (`release`) while `active`: on a press
 * on the page around the stack that hits no block and not the text toolbar
 * (what is portalled out — menus, the settings field — is not on the page),
 * and on an Escape nothing else took, outside running text and fields.
 */
function useActiveBlockRelease(active: boolean, stackRef: MutableRefObject<HTMLDivElement | null>, release: () => void) {
  const releaseRef = useRef(release);
  releaseRef.current = release;
  useEffect(() => {
    const stack = stackRef.current;
    if (!active || !stack) return;
    let page: HTMLElement | null = stack.parentElement;
    while (page && !/(auto|scroll)/.test(getComputedStyle(page).overflowY)) page = page.parentElement;
    const onPointerDown = (e: globalThis.PointerEvent) => {
      const target = e.target as Element;
      if (!page?.contains(target) || target.closest('[data-block-item], .block-stack-toolbar')) return;
      releaseRef.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const focus = document.activeElement;
      if (focus?.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""], [role="dialog"]')) return;
      releaseRef.current();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [active, stackRef]);
}
