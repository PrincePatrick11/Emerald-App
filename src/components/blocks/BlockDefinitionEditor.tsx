import { useRef, useState, type MouseEvent } from 'react';
import { Reorder, useDragControls } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { EyeOff, GripVertical, ListOrdered, Lock, Plus, SlidersHorizontal, Smile, Trash2 } from '../../lib/emeraldIconSet';
import ContextMenu, { type ContextMenuAction } from '../ui/ContextMenu';
import LibraryPageFrame from '../ui/LibraryPageFrame';
import PageHead, { HeadToggleChip, PageHeadIcon, PageHeadSub, PageHeadTitle } from '../ui/PageHead';
import type { PropertiesSectionDef } from '../ui/PropertiesFrame';
import { PropertiesSection } from '../sidebar/fields/EntryReadSections';
import { SidebarPropertyRow } from '../sidebar/fields/SidebarSection';
import { FaviconGlyph } from '../sidebar/fields/Favicon';
import { useBlockDefinitionStore } from '../../store/blockDefinitionStore';
import { useBlockDraftStore, type DefinitionDraft } from '../../store/draftStore';
import { useDraftPage } from '../../hooks/useDraftPage';
import { useShrunkIcon } from '../../hooks/useShrunkIcon';
import {
  canBeEmpty, elementKind, elementKindLabelKey, initialUses, newElement, prefillFromStored, prefillStored, withFieldUse,
  type ElementDef, type FieldKindDef, type FieldUse,
} from '../../lib/blocks/fields';
import { fieldKinds } from '../../lib/blocks/fieldKinds';
import { definitionLabel } from '../../lib/blocks/blockAttrs';
import { changedValueUses, DEFAULT_DEFINITION_ICON, type BlockDefinition, type DefinitionDisplay } from '../../lib/blocks/definitions';
import { REORDER_SPRING } from '../../lib/motion';
import { OP_PROP_SELECT_CLASSES } from '../../lib/styleClasses';
import BlockCheckbox from './BlockCheckbox';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import { applyValueUsesToCopies, copiesWithOtherValueUses, type CopiesToUpdate } from '../../store/definitionCopies';
import { reportSaveError } from '../../store/saveNoticeStore';
import FieldUseToggles from './FieldUseToggles';
import { fieldKindView } from './fieldKindViews';

/** What "Done" switched in "Filter and sort", and the copies that still say otherwise. */
type CopiesPending = CopiesToUpdate & { uses: Map<string, boolean> };

const draftOf = (d: DefinitionDraft): DefinitionDraft => ({
  name: d.name, icon: d.icon, elements: d.elements, display: d.display,
});

interface Props {
  definition: BlockDefinition;
  /** Back to the list. The back link above the title leaves the draft behind (the list
   *  shows it as unsaved); "Done" and "Cancel" settle it first. */
  onClose: () => void;
  onDelete: () => void;
  /** Just created with "New": "Cancel" deletes it for good, quietly (`onDiscard`). */
  onDiscard: () => void;
  isNew?: boolean;
}

/**
 * A custom block's page (`LibraryPageFrame`): a head like an entry's — icon,
 * name, and its display rules as switch chips under the name — and below it
 * the fields (add, name, sort, remove, and where each shows outside the
 * block). The properties window only shows: icon, the display rules and how
 * many fields it has.
 *
 * A draft is edited (`useDraftPage`); only "Done" writes it. Nothing here
 * reaches an entry by itself: what is already inserted is a copy of its own.
 * Only when "Done" switched a field's "Filter and sort" and copies still say
 * otherwise, the page asks before it closes whether to take it into them
 * (`CopiesQuestion`); without a yes they stay as they are.
 */
export default function BlockDefinitionEditor({ definition, onClose, onDelete, onDiscard, isNew }: Props) {
  const { t } = useTranslation();
  const updateDefinition = useBlockDefinitionStore((s) => s.updateDefinition);
  // What "Done" switched in "Filter and sort", asked about before the page closes. A ref,
  // not state: `finish` calls `onClose` right after `save`, before a state set in `save` would show.
  const pendingCopies = useRef<CopiesPending | null>(null);
  const [copiesQuestion, setCopiesQuestion] = useState<CopiesPending | null>(null);
  const { draft, setDraft, patch, dirty, busy, finish, cancel } = useDraftPage({
    store: useBlockDraftStore,
    viewType: 'blocks',
    id: definition.id,
    label: (current) => definitionLabel(t, current),
    saved: draftOf(definition),
    save: async (id, changes) => {
      const before = definition.elements;
      await updateDefinition(id, changes);
      const uses = changes.elements ? changedValueUses(before, changes.elements) : new Map<string, boolean>();
      // A failed count only means no question: the save itself went through.
      const copies = await copiesWithOtherValueUses(id, uses).catch((e: unknown): CopiesToUpdate => {
        console.error('[BlockDefinitionEditor] counting copies failed:', e);
        return { count: 0, busy: 0 };
      });
      pendingCopies.current = copies.count > 0 ? { ...copies, uses } : null;
    },
    onClose: () => {
      const pending = pendingCopies.current;
      pendingCopies.current = null;
      if (pending) setCopiesQuestion(pending);
      else onClose();
    },
    onCancelNew: isNew ? onDiscard : undefined,
    logTag: 'BlockDefinitionEditor',
  });
  const [menu, setMenu] = useState<{ x: number; y: number; actions: ContextMenuAction[] } | null>(null);

  const patchDisplay = (p: Partial<DefinitionDisplay>) => setDraft((d) => ({ ...d, display: { ...d.display, ...p } }));
  const setElements = (fn: (elements: ElementDef[]) => ElementDef[]) =>
    setDraft((d) => ({ ...d, elements: fn(d.elements) }));
  const patchElement = (id: string, p: Partial<ElementDef>) =>
    setElements((els) => els.map((e) => (e.id === id ? { ...e, ...p } : e)));

  // Its start values written out: the copies keep them whatever later start values are.
  const addElement = (kind: FieldKindDef) => setElements((els) => [...els, newElement(kind, initialUses(kind.id))]);
  const removeElement = (id: string) => setElements((els) => els.filter((e) => e.id !== id));
  const reorderElements = (ids: string[]) => setElements((els) => {
    const byId = new Map(els.map((e) => [e.id, e]));
    return ids.some((id) => !byId.has(id)) ? els : ids.map((id) => byId.get(id)!);
  });

  const openAddMenu = (e: MouseEvent) => setMenu({
    x: e.clientX,
    y: e.clientY,
    actions: fieldKinds().map((kind) => {
      const Icon = kind.icon;
      return { label: t(kind.labelKey), icon: <Icon size={12} />, onClick: () => addElement(kind) };
    }),
  });

  const setIcon = useShrunkIcon((icon) => patch({ icon }), 'BlockDefinitionEditor');

  const onOff = (on: boolean) => t(on ? 'properties.on' : 'properties.off');
  // Only shown, like an entry's: everything is changed in the head and the fields below.
  const sections: PropertiesSectionDef[] = [{
    id: 'general',
    icon: SlidersHorizontal,
    label: t('properties.general'),
    content: (
      <PropertiesSection>
        <SidebarPropertyRow icon={<Smile size={14} />} label={t('properties.icon')} value={<FaviconGlyph value={draft.icon || DEFAULT_DEFINITION_ICON} className="w-4 h-4 text-sm" />} />
        <SidebarPropertyRow icon={<EyeOff size={14} />} label={t('blocks.fields.hideEmptyShort')} value={onOff(draft.display.readHideEmpty)} muted={!draft.display.readHideEmpty} />
        <SidebarPropertyRow icon={<Lock size={14} />} label={t('blocks.fields.readOnly')} value={onOff(draft.display.readOnly)} muted={!draft.display.readOnly} />
        <SidebarPropertyRow icon={<ListOrdered size={14} />} label={t('blocks.library.fields')} value={draft.elements.length} muted={draft.elements.length === 0} />
      </PropertiesSection>
    ),
  }];

  return (
    <LibraryPageFrame
      backLabel={t('nav.blocks')}
      onBack={onClose}
      draft={{ dirty, busy, onDone: () => void finish(), onCancel: cancel, onDelete }}
      head={(
        // Its switches are the line under the name (Z56, way A); there is nothing else to show beside the page.
        <PageHead
          isEditing
          icon={(
            // The fallback is the default icon: without one the block would appear in menus without a glyph.
            <PageHeadIcon
              label={t('entryHead.changeIcon')}
              glyph={<FaviconGlyph value={draft.icon || DEFAULT_DEFINITION_ICON} className="entry-head-glyph" />}
              value={draft.icon}
              onChange={(icon) => void setIcon(icon)}
              fallback={DEFAULT_DEFINITION_ICON}
            />
          )}
          title={(
            <PageHeadTitle
              value={draft.name}
              onChange={(name) => patch({ name })}
              placeholder={t('blocks.library.namePlaceholder')}
              ariaLabel={t('blocks.library.name')}
            />
          )}
          sub={(
            <PageHeadSub fields>
              <HeadToggleChip
                label={t('blocks.fields.hideEmptyShort')}
                title={t('blocks.fields.hideEmpty')}
                checked={draft.display.readHideEmpty}
                onChange={(v) => patchDisplay({ readHideEmpty: v })}
              />
              <HeadToggleChip
                label={t('blocks.fields.readOnly')}
                title={t('blocks.fields.readOnlyHint')}
                checked={draft.display.readOnly}
                onChange={(v) => patchDisplay({ readOnly: v })}
              />
            </PageHeadSub>
          )}
        />
      )}
      sections={sections}
    >
      <div className="max-w-3xl space-y-6">
        {/* Fields */}
        <section className="space-y-2">
          <p className="label-xs">{t('blocks.library.fields')}</p>
          <Reorder.Group as="div" axis="y" values={draft.elements.map((e) => e.id)} onReorder={reorderElements} className="space-y-2">
            {draft.elements.map((element) => (
              <ElementRow
                key={element.id}
                element={element}
                blockHidesEmpty={draft.display.readHideEmpty}
                onPatch={(p) => patchElement(element.id, p)}
                // Against the field as it is then: two quick clicks both hold.
                onUse={(use, on) => setElements((els) => els.map((e) => (e.id === element.id ? withFieldUse(e, use, on) : e)))}
                onRemove={() => removeElement(element.id)}
              />
            ))}
          </Reorder.Group>
          <button type="button" className="block-insert-btn" onClick={openAddMenu}>
            <Plus size={12} />
            <span>{t('blocks.library.addField')}</span>
          </button>
        </section>
      </div>

      {menu && <ContextMenu x={menu.x} y={menu.y} actions={menu.actions} onClose={() => setMenu(null)} />}
      {copiesQuestion && (
        <CopiesQuestion
          count={copiesQuestion.count}
          busyCount={copiesQuestion.busy}
          onApply={() => applyValueUsesToCopies(definition.id, copiesQuestion.uses)}
          onDone={() => { setCopiesQuestion(null); onClose(); }}
        />
      )}
    </LibraryPageFrame>
  );
}

/**
 * "Take it into the copies?" after "Done" switched a field's "Filter and
 * sort": the copies already inserted keep their own switches unless the user
 * says yes. Closing it in any other way leaves them as they are.
 */
function CopiesQuestion({ count, busyCount, onApply, onDone }: {
  count: number;
  /** Copies left alone because their entry or template is being edited. */
  busyCount: number;
  onApply: () => Promise<unknown>;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const apply = async () => {
    setBusy(true);
    try {
      await onApply();
    } catch (e: unknown) {
      // One batch: on failure no copy changed, and the notice says so.
      reportSaveError(e, 'BlockDefinitionEditor');
    }
    onDone();
  };
  return (
    <Modal
      title={t('blocks.library.copies.title')}
      onClose={() => { if (!busy) onDone(); }}
      widthClassName="w-[440px]"
      bodyClassName="modal-body space-y-2"
      footer={(
        <>
          <Button tone="neutral" onClick={onDone} disabled={busy}>{t('blocks.library.copies.keep')}</Button>
          <Button tone="jade" onClick={() => void apply()} disabled={busy}>{t('blocks.library.copies.apply')}</Button>
        </>
      )}
    >
      <p className="text-sm text-secondary" data-copies-question>{t('blocks.library.copies.question', { count })}</p>
      {busyCount > 0 && <p className="text-xs text-muted">{t('blocks.library.copies.busy', { count: busyCount })}</p>}
      <p className="text-xs text-muted">{t('blocks.library.copies.hint')}</p>
    </Modal>
  );
}

function ElementRow({ element, blockHidesEmpty, onPatch, onUse, onRemove }: {
  element: ElementDef;
  blockHidesEmpty: boolean;
  onPatch: (p: Partial<ElementDef>) => void;
  onUse: (use: FieldUse, on: boolean) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const controls = useDragControls();
  const Icon = elementKind(element).icon;
  const view = fieldKindView(element);
  const hides = element.hideWhenEmpty ?? blockHidesEmpty;
  return (
    <Reorder.Item
      as="div"
      value={element.id}
      dragListener={false}
      dragControls={controls}
      transition={REORDER_SPRING}
      style={{ position: 'relative' }}
      className="block-def-element"
    >
      <div className="flex items-center gap-2">
        <span
          onPointerDown={(e) => controls.start(e)}
          className="block-row-action cursor-grab active:cursor-grabbing touch-none"
          title={t('blocks.dragToMove')}
        >
          <GripVertical size={12} />
        </span>
        <span className="block-def-kind" title={t(elementKindLabelKey(element.kind))}>
          <Icon size={12} />
        </span>
        <input
          className={OP_PROP_SELECT_CLASSES}
          value={element.label}
          placeholder={t(elementKindLabelKey(element.kind))}
          aria-label={t('blocks.fields.label')}
          onChange={(e) => onPatch({ label: e.target.value })}
        />
        <FieldUseToggles element={element} onChange={onUse} />
        <button
          type="button"
          className="block-row-action"
          onClick={onRemove}
          title={t('blocks.library.removeField')}
          aria-label={t('blocks.library.removeField')}
        >
          <Trash2 size={12} />
        </button>
      </div>
      <div className="block-def-element-body">
        {view?.Settings && <view.Settings element={element} variant="builder" onPatch={onPatch} />}
        {canBeEmpty(element.kind) && (
          <BlockCheckbox
            checked={hides}
            // Same as the block rule: no value of its own; the block's rule applies.
            onChange={(v) => onPatch({ hideWhenEmpty: v === blockHidesEmpty ? undefined : v })}
            label={t('blocks.fields.hideEmpty')}
          />
        )}
        {view?.DefinitionSettings && <view.DefinitionSettings element={element} variant="builder" onPatch={onPatch} />}
        {/* A kind without a prefill (text: it would be markup in the definition) offers none. */}
        {elementKind(element).prefill && <PrefillEditor element={element} onPatch={onPatch} />}
      </div>
    </Reorder.Item>
  );
}

/**
 * The default of a field: when checked, every new copy gets this value,
 * in the field's own input (a checklist with its items, yes/no set to "Yes"). Whether it is checked is held by
 * the builder itself: an emptied input (the number while retyping) should not
 * immediately collapse the field again.
 */
function PrefillEditor({ element, onPatch }: { element: ElementDef; onPatch: (p: Partial<ElementDef>) => void }) {
  const { t } = useTranslation();
  // A default being present means checked; `armed` keeps the check while the input is still empty.
  const [armed, setArmed] = useState(false);
  const on = armed || element.defaultValue !== undefined;
  const prefill = elementKind(element).prefill;
  const Input = fieldKindView(element)?.Input;
  const toggle = (next: boolean) => {
    setArmed(next);
    // What a ticked prefill starts with, as the kind says (yes/no: "Yes" — "No" it is without one).
    onPatch({ defaultValue: next ? prefill?.startValue : undefined });
  };
  return (
    <>
      <BlockCheckbox checked={on} onChange={toggle} label={t('blocks.library.prefill')} hint={t('blocks.library.prefillHint')} />
      {on && Input && (
        <Input
          element={element}
          stored={prefillStored(element)}
          onChange={(stored) => onPatch({ defaultValue: prefillFromStored(element, stored) })}
        />
      )}
    </>
  );
}
