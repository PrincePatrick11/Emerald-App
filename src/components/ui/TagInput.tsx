import { useState, useRef, type ReactNode } from 'react';
import { useShallow } from 'zustand/shallow';
import { useTranslation } from 'react-i18next';
import { Plus, Tag, X } from '../../lib/emeraldIconSet';
import { chipStyle } from './ChipLine';
import FromBlockMark from './FromBlockMark';
import { randomTagColor, useTagMap, useTagStore } from '../../store/tagStore';
import { generateId } from '../../lib/helpers';
import { tagNameKey } from '../../lib/tagRefs';
import type { Tag as TagRow } from '../../types';
import { useSettingsStore } from '../../store/settingsStore';
import { setActiveView } from '../../store/tabStore';
import { tagChipHandlers } from '../../lib/tagWindow';
import { useOutsideClick } from '../../hooks/useOutsideClick';

interface TagInputProps {
  /** Tag IDs. Those of tags in the trash stay invisibly in the list. */
  tags: string[];
  /** `picked`: the tag just added, named on its own — a tag fetched back from the trash may still stand
   *  in the stale list (it was taken off this entry meanwhile), so the list alone does not show it as new. */
  onChange: (tags: string[], picked?: string) => void;
  readOnly?: boolean;
  /** Reading only: `row` makes the chips 24px tall, for the sidebar,
   *  where they stand in line with the list rows above them. */
  chipSize?: 'default' | 'row';
  /** Flush with the fields around it (a dialog), instead of indented like the sidebar's rows. */
  flush?: boolean;
  /** Dialogs that save later: a new name does not become a tag at once but a draft
   *  with an ID of its own in `tags`; the caller creates it on saving (`commitDraftTags`). */
  drafts?: DraftTag[];
  onDraftsChange?: (drafts: DraftTag[]) => void;
  /** Dialogs that save later: the text typed into the field, held by the caller, so that
   *  it counts as an unsaved change and Save takes it as a tag (`commitDraftTags`). */
  pending?: string;
  onPendingChange?: (text: string) => void;
  /** A filter rather than a field to tag with (the export menu): only existing tags,
   *  a new name neither becomes one nor points at the Tags view. */
  existingOnly?: boolean;
  /** Tags the entry's blocks give (`Entry.block_tags`): after the user's, marked as the block's, never removable here. */
  blockTags?: readonly BlockTagChip[];
  /** Whether a saved tag's chip opens the tag window (`previewStore`). Off for a
   *  filter whose chips only say what is picked (the export menu). Drafts never do,
   *  nor does a dialog that saves later (`onDraftsChange`): whatever the window opens
   *  could leave its view and take the unsaved dialog with it. */
  openable?: boolean;
  /** In one row with the chips instead of a field below them (an entry's head): "+ Tag" at their end
   *  opens a small field in its place, `after` follows it (the head's "+ Task"). */
  inline?: boolean;
  after?: ReactNode;
}

/** A tag a block gives, with the name of the block (or blocks) giving it. */
export interface BlockTagChip {
  id: string;
  blockName: string;
}

export type DraftTag = Pick<TagRow, 'id' | 'name' | 'color'>;

/**
 * Creates the drafts still in `tags` and returns the list with their real IDs.
 * `pending`, a name typed but not yet confirmed with Enter, is added as Enter
 * would add it: an existing tag of that name, else a new one where the
 * settings allow creating tags here.
 */
export async function commitDraftTags(tags: string[], drafts: DraftTag[], pending = ''): Promise<string[]> {
  const { ensureTag, getByName } = useTagStore.getState();
  const result: string[] = [];
  for (const id of tags) {
    const draft = drafts.find((d) => d.id === id);
    if (!draft) { result.push(id); continue; }
    // ensureTag finds a tag of the same name, even one from the trash (keeping its own colour);
    // the draft's colour only goes to a tag that is really new.
    const tag = await ensureTag(draft.name, undefined, draft.color);
    result.push(tag.id);
  }
  const name = pending.trim();
  if (name) {
    const existing = getByName(name);
    if (existing) result.push(existing.id);
    else if (useSettingsStore.getState().settings.tags.createInline) result.push((await ensureTag(name)).id);
  }
  return [...new Set(result)];
}

export default function TagInput({ tags, onChange, readOnly = false, chipSize = 'default', flush = false, drafts, onDraftsChange, pending, onPendingChange, existingOnly = false, blockTags = [], openable = true, inline = false, after }: TagInputProps) {
  const { t } = useTranslation();
  const { tags: allTags, ensureTag, getByName } = useTagStore(
    useShallow((s) => ({ tags: s.tags, ensureTag: s.ensureTag, getByName: s.getByName }))
  );
  const activeDrafts = (drafts ?? []).filter((d) => tags.includes(d.id));
  const tagMap = useTagMap();
  // In the order of `tags`, drafts among the real ones.
  const shown = tags
    .map((id) => tagMap.get(id) ?? activeDrafts.find((d) => d.id === id))
    .filter((tag): tag is DraftTag => !!tag);
  /** A saved tag's chip opens the tag window; a draft has nothing to show yet. */
  const canOpen = (id: string) => openable && !onDraftsChange && tagMap.has(id);
  // The blocks' tags: the chip's look with a dashed edge, the block's mark (with its tooltip) instead of the "×".
  const blockChips = blockTags.flatMap(({ id, blockName }) => {
    const tag = tagMap.get(id);
    if (!tag) return [];
    return [(
      <span
        key={tag.id}
        className="h-6 inline-flex items-center gap-1 px-2.5 rounded-full text-xs font-medium max-w-full border"
        style={chipStyle(tag.color, true)}
      >
        {canOpen(tag.id) ? <ChipName tag={tag} /> : <span className="min-w-0 truncate">{tag.name}</span>}
        <FromBlockMark name={blockName} className="text-current opacity-70" />
      </span>
    )];
  });
  const createInline = useSettingsStore((s) => s.settings.tags.createInline);
  const [ownInput, setOwnInput] = useState('');
  // Controlled by the caller exactly when it listens to the typing.
  const input = onPendingChange ? (pending ?? '') : ownInput;
  const setInput = onPendingChange ?? setOwnInput;
  const [open, setOpen] = useState(false);
  // Inline: whether "+ Tag" has turned into its field.
  const [adding, setAdding] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const suggestions = allTags.filter(
    (t) =>
      t.name.toLowerCase().includes(input.toLowerCase()) &&
      !tags.includes(t.id)
  );

  const trimmedInput = input.trim();
  const draftByName = (name: string) => activeDrafts.find((d) => tagNameKey(d.name) === tagNameKey(name));
  const inputMatchesTag = !!trimmedInput && (!!getByName(trimmedInput) || !!draftByName(trimmedInput));

  const addTag = async (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) { setInput(''); return; }
    const pick = (id: string) => {
      onChange([...new Set([...tags, id])], id);
      setInput('');
      setOpen(false);
    };
    // A filter picks from existing tags only; a typed new name adds nothing.
    if (existingOnly) {
      const existing = getByName(trimmed);
      if (existing) pick(existing.id);
      return;
    }
    // Without permission to create, only existing tags; the hint in the menu below
    // says where new ones come from.
    if (!createInline && !getByName(trimmed)) { setOpen(true); return; }
    if (onDraftsChange && !getByName(trimmed)) {
      const draft = draftByName(trimmed) ?? { id: generateId(), name: trimmed, color: randomTagColor() };
      onDraftsChange([...activeDrafts.filter((d) => d.id !== draft.id), draft]);
      pick(draft.id);
      return;
    }
    // ensureTag finds "foo" also as "Foo". Always write: if it fetches a
    // tag from the trash, it also takes it out of this entry, and the
    // list here would then be stale.
    pick((await ensureTag(trimmed)).id);
  };

  const removeTag = (id: string) => {
    onChange(tags.filter((t) => t !== id));
    if (drafts?.some((d) => d.id === id)) onDraftsChange?.(drafts.filter((d) => d.id !== id));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      if (input.trim()) addTag(input);
    } else if (e.key === 'Backspace' && !input && shown.length > 0) {
      removeTag(shown[shown.length - 1].id);
    } else if (e.key === 'Escape' && open) {
      // Only the suggestions close: a surrounding `Modal` listens on the document.
      e.stopPropagation();
      setOpen(false);
    } else if (e.key === 'Escape' && inline) {
      e.stopPropagation();
      setInput('');
      setAdding(false);
    }
  };

  // Close dropdown on outside click. Escape is not handled here but in the
  // input's onKeyDown (see handleKeyDown).
  const wrapperRef = useRef<HTMLDivElement>(null);
  useOutsideClick(open, () => setOpen(false), { refs: [wrapperRef] });

  if (readOnly) {
    if (shown.length === 0 && blockChips.length === 0) return null;
    return (
      <div className="flex flex-wrap gap-1.5">
        {shown.map((tag) => {
          const className = `px-2 rounded-full text-xs font-medium border ${chipSize === 'row' ? 'h-6 inline-flex items-center' : 'py-0.5'}`;
          return canOpen(tag.id)
            ? <ChipName key={tag.id} tag={tag} className={className} style={chipStyle(tag.color)} />
            : <span key={tag.id} className={className} style={chipStyle(tag.color)}>{tag.name}</span>;
        })}
        {blockChips}
      </div>
    );
  }

  const menu = open && ((input && !existingOnly) || suggestions.length > 0) && (
    <div className="absolute top-full left-0 mt-1 z-50 bg-well-solid border border-edge-default rounded-lg shadow-menu min-w-[160px] py-1">
      {suggestions.map((t) => (
        <button
          key={t.id}
          onMouseDown={(e) => { e.preventDefault(); addTag(t.name); }}
          className="w-full text-left px-3 py-1.5 text-xs hover:bg-well-raise flex items-center gap-2"
        >
          <span
            className="w-2 h-2 rounded-full flex-shrink-0"
            style={{ backgroundColor: t.color }}
          />
          {t.name}
        </button>
      ))}
      {trimmedInput && !inputMatchesTag && !existingOnly && (createInline ? (
        <button
          onMouseDown={(e) => { e.preventDefault(); addTag(input); }}
          className="w-full text-left px-3 py-1.5 text-xs text-accent hover:bg-well-raise"
        >
          {t('tags.createNamed', { name: trimmedInput })}
        </button>
      ) : onDraftsChange ? (
        // A dialog that saves later: the hint only — going to the Tags view would leave the unsaved dialog behind.
        <p className="px-3 py-1.5 text-xs text-muted">{t('tags.unknownOpenView', { name: trimmedInput })}</p>
      ) : (
        <button
          onMouseDown={(e) => { e.preventDefault(); setOpen(false); setActiveView({ type: 'tags' }); }}
          className="w-full text-left px-3 py-1.5 text-xs text-muted hover:bg-well-raise"
        >
          {t('tags.unknownOpenView', { name: trimmedInput })}
        </button>
      ))}
    </div>
  );

  const ownChips = shown.map((tag) => (
    <span
      key={tag.id}
      className="h-6 inline-flex items-center gap-0.5 pl-2.5 pr-1 rounded-full text-xs font-medium max-w-full border"
      style={chipStyle(tag.color)}
    >
      {canOpen(tag.id) ? <ChipName tag={tag} /> : <span className="min-w-0 truncate">{tag.name}</span>}
      <button
        type="button"
        onClick={() => removeTag(tag.id)}
        className="tag-chip-remove flex-shrink-0"
        title={t('properties.removeTag')}
        aria-label={`${t('properties.removeTag')}: ${tag.name}`}
      >
        <X size={12} />
      </button>
    </span>
  ));

  if (inline) {
    return (
      <div ref={wrapperRef} className="relative flex flex-wrap items-center gap-1.5">
        {ownChips}
        {blockChips}
        {adding ? (
          <span className="relative inline-flex">
            <input
              ref={inputRef}
              autoFocus
              value={input}
              onChange={(e) => { setInput(e.target.value); setOpen(true); }}
              onKeyDown={handleKeyDown}
              onFocus={() => setOpen(true)}
              // Left empty, the field turns back into "+ Tag"; a picked suggestion keeps it open for the next one.
              onBlur={() => { if (!input.trim()) { setAdding(false); setOpen(false); } }}
              placeholder={t('properties.tagName')}
              aria-label={t('properties.addTag')}
              className="head-add-pill head-add-pill--field selectable"
            />
            {menu}
          </span>
        ) : (
          <button type="button" className="head-add-pill" onClick={() => setAdding(true)}>
            <Plus size={12} />
            <span>{t('properties.tagShort')}</span>
          </button>
        )}
        {after}
      </div>
    );
  }

  // Editing happens in a properties section (`TagsField`, templates and windows), in dialogs (`flush`, with drafts) and in a filter (`existingOnly`): the chips (24px,
  // with a round "×") stand on their own, with the field "Add tag …" below.
  return (
    <div ref={wrapperRef} className="relative flex flex-col gap-1">
      {(shown.length > 0 || blockChips.length > 0) && (
        <div className={`flex flex-wrap gap-1.5 pt-0.5 pb-1 ${flush ? '' : 'pl-2.5 pr-3'}`}>
          {ownChips}
          {blockChips}
        </div>
      )}
      {/* Indented like the sidebar's rows, not like its headings. */}
      <div className={`sidebar-add-field ${flush ? '' : 'ml-[9px] mr-3'}`}>
        <Tag size={14} />
        <input
          ref={inputRef}
          value={input}
          onChange={(e) => { setInput(e.target.value); setOpen(true); }}
          onKeyDown={handleKeyDown}
          onFocus={() => setOpen(true)}
          placeholder={t('properties.addTag')}
          aria-label={t('properties.addTag')}
          className="selectable"
        />
      </div>
      {menu}
    </div>
  );
}

/**
 * A tag's name as the way into the tag window (click; Enter from the
 * keyboard) or, with a middle click, into a new tab with the tag's overview:
 * the whole chip when reading (`className` and `style` make it one), else
 * the name inside a chip that keeps its "×" or its block mark beside it.
 */
function ChipName({ tag, className = 'min-w-0 truncate', style }: {
  tag: DraftTag;
  className?: string;
  style?: React.CSSProperties;
}) {
  const { t } = useTranslation();
  const handlers = tagChipHandlers(tag.id);
  return (
    <button type="button" {...handlers} className={`tag-chip-open ${className}`} style={style} title={t('preview.openTag', { name: tag.name })}>
      {tag.name}
    </button>
  );
}
