import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Eye, EyeOff, GripVertical, Pencil, Plus, RotateCcw, Trash2 } from '../../../lib/emeraldIconSet';
import Button from '../../ui/Button';
import FieldDropdown from '../../ui/FieldDropdown';
import { RENAME_INPUT_CLASS } from '../../ui/ListItem';
import RenameField from '../../ui/RenameField';
import TabIconButton from '../../ui/TabIconButton';
import { IconPicker } from '../../sidebar/fields/EditProperties';
import { RailGroupGlyph } from '../RailGroup';
import SettingsSection from './SettingsSection';
import { useShrunkIcon } from '../../../hooks/useShrunkIcon';
import { useSettingsStore } from '../../../store/settingsStore';
import { trackPointerDrag } from '../../../lib/pointerDrag';
import {
  RAIL_ALWAYS_SHOWN, RAIL_GROUPS_MAX, RAIL_ITEMS, addGroup, cutGroupName, defaultRailLayout, isDefaultRailLayout, isGroupSlot,
  placeGroup, placeItem, railGroupDefault, railRows, removeGroup, renameGroup, setGroupIcon, setItemGroup, toggleHidden,
  type RailGroupSlot, type RailLayout, type RailRow,
} from '../../../lib/railLayout';

/** A row being dragged: where it stood and where it would land — a button's index among the other rows, a group's among the other places. */
interface Drag { row: RailRow; from: number; at: number }

const rowKey = (row: RailRow) => (row.kind === 'group' ? `group:${row.id}` : row.id);

function placed(layout: RailLayout, drag: Drag | null): RailLayout {
  // Where it stood, nothing changes: placed anew, a button under an empty group's heading would join it.
  if (!drag || drag.at === drag.from) return layout;
  return drag.row.kind === 'item' ? placeItem(layout, drag.row.id, drag.at) : placeGroup(layout, drag.row.id, drag.at);
}

/**
 * Where a dragged row lands with the pointer at `y`: how many of the others
 * have their middle above it — for a button the other rows, for a group the
 * other places, a group with its members (`data-rail-slot`) as one.
 */
function landingIndex(list: HTMLElement | null, row: RailRow, y: number): number {
  const blocks = new Map<string, { top: number; bottom: number }>();
  for (const el of list?.querySelectorAll<HTMLElement>('[data-rail-row]') ?? []) {
    const key = row.kind === 'item' ? el.dataset.railRow! : el.dataset.railSlot!;
    if (key === rowKey(row)) continue;
    const box = el.getBoundingClientRect();
    const block = blocks.get(key);
    blocks.set(key, { top: Math.min(block?.top ?? box.top, box.top), bottom: Math.max(block?.bottom ?? box.bottom, box.bottom) });
  }
  return [...blocks.values()].filter((b) => (b.top + b.bottom) / 2 < y).length;
}

/** Changes the open vault's arrangement as it is now — an icon may take a moment to be stored. */
const changeLayout = (change: (layout: RailLayout) => RailLayout) => {
  const { settings, update } = useSettingsStore.getState();
  update('rail', { layout: change(settings.rail.layout) });
};

/** Gives the focus to the first match of `selector` once React has drawn — only if what had it is gone. */
const refocus = (selector: string) => requestAnimationFrame(() => {
  if (document.activeElement === document.body) document.querySelector<HTMLElement>(selector)?.focus();
});

/** A group's symbol in its heading: a click chooses another one, as for a view. */
function GroupSymbol({ slot, name }: { slot: RailGroupSlot; name: string }) {
  const { t } = useTranslation();
  const setIcon = useShrunkIcon((icon) => changeLayout((l) => setGroupIcon(l, slot.group, icon)), 'RailSettings');
  const label = t('settings.railGroupSymbol', { name });
  return (
    <IconPicker
      label={label}
      symbols
      align="left"
      value={slot.icon}
      onChange={(icon) => void setIcon(icon)}
      onRemove={() => void setIcon('')}
      button={({ open, expanded }) => (
        <button type="button" onClick={open} aria-haspopup="menu" aria-expanded={expanded} aria-label={label} title={label} className="rail-settings-symbol">
          <RailGroupGlyph slot={slot} size={16} />
        </button>
      )}
    />
  );
}

/** A group's name being changed; `onDone` once, with `null` for Escape. */
function GroupNameField({ initial, placeholder, label, onDone }: {
  initial: string;
  placeholder: string;
  label: string;
  onDone: (name: string | null) => void;
}) {
  const [value, setValue] = useState(initial);
  // Enter takes the field away, and that blurs it: one of the two counts.
  const done = useRef(false);
  const finish = (name: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(name);
  };
  return (
    <RenameField
      value={value}
      onChange={(next) => setValue(cutGroupName(next))}
      onCommit={() => finish(value)}
      onCancel={() => finish(null)}
      placeholder={placeholder}
      ariaLabel={label}
      className={`${RENAME_INPUT_CLASS} font-semibold`}
    />
  );
}

/**
 * Settings → Rail: the buttons at the bottom of the rail, one row each, a
 * group as a heading above its members. The grip moves a row (a group with
 * its members), the menu puts a button on its own or into a group, the eye
 * hides it; a group can be added, renamed, given a symbol and deleted, the
 * default ones too — every change applies at once, to the open vault only.
 */
export default function RailSettings() {
  const { t } = useTranslation();
  const layout = useSettingsStore((s) => s.settings.rail.layout);
  const [drag, setDrag] = useState<Drag | null>(null);
  /** The group whose name is being changed, and what its field starts with. */
  const [renaming, setRenaming] = useState<{ group: string; initial: string } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const shown = placed(layout, drag);
  const rows = railRows(shown);

  // A drag still under way when the page closes must not write anything.
  const cancelDrag = useRef<(() => void) | null>(null);
  useEffect(() => () => cancelDrag.current?.(), []);

  // Not `usePointerReorder`: it moves one row of a flat list; here a group takes
  // its members along, and where a button lands decides its group.
  const startDrag = (e: ReactPointerEvent, row: RailRow) => {
    if (e.button !== 0) return;
    e.preventDefault();
    cancelDrag.current?.();
    const from = row.kind === 'item'
      ? rows.indexOf(row)
      : layout.slots.findIndex((s) => isGroupSlot(s) && s.group === row.id);
    let at = from;
    let y = e.clientY;
    const land = () => {
      at = landingIndex(listRef.current, row, y);
      setDrag({ row, from, at });
    };
    setDrag({ row, from, at });
    // The wheel moves the list under a pointer standing still.
    window.addEventListener('scroll', land, true);
    cancelDrag.current = trackPointerDrag(e, {
      onMove: (ev) => {
        y = ev.clientY;
        land();
      },
      onEnd: ({ cancelled }) => {
        cancelDrag.current = null;
        window.removeEventListener('scroll', land, true);
        setDrag(null);
        if (!cancelled && at !== from) changeLayout((l) => placed(l, { row, from, at }));
      },
    });
  };

  const defaultName = (group: string) => t(railGroupDefault(group).labelKey);
  const nameOf = (slot: RailGroupSlot) => slot.name ?? defaultName(slot.group);
  const groups = layout.slots.filter(isGroupSlot);
  const groupOptions = [
    { value: 'single', label: t('settings.railSingle') },
    ...groups.map((slot) => ({ value: slot.group, label: nameOf(slot), icon: <RailGroupGlyph slot={slot} size={14} /> })),
  ];

  const startNewGroup = () => {
    let group = '';
    changeLayout((l) => {
      const added = addGroup(l);
      group = added.group;
      return added.layout;
    });
    setRenaming({ group, initial: '' });
  };
  const finishRename = (group: string, name: string | null) => {
    setRenaming(null);
    refocus(`[data-rail-rename="${group}"]`);
    // Left as the default name, it stays translated.
    if (name !== null) changeLayout((l) => renameGroup(l, group, name.trim() === defaultName(group) ? '' : name));
  };

  const grip = (row: RailRow) => (
    <span
      onPointerDown={(e) => startDrag(e, row)}
      title={t('settings.railDrag')}
      aria-label={t('settings.railDrag')}
      className="rail-settings-grip flex-shrink-0 cursor-grab active:cursor-grabbing touch-none"
    >
      <GripVertical size={16} />
    </span>
  );

  const dragKey = drag && rowKey(drag.row);
  return (
    <SettingsSection
      title={t('settings.railCard')}
      description={t('settings.railHelp')}
      aside={(
        <span className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" className="whitespace-nowrap" data-rail-add disabled={groups.length >= RAIL_GROUPS_MAX} onClick={startNewGroup}>
            <Plus size={14} />
            {t('settings.railGroupAdd')}
          </Button>
          <Button variant="secondary" className="whitespace-nowrap" disabled={isDefaultRailLayout(layout)} onClick={() => changeLayout(defaultRailLayout)}>
            <RotateCcw size={14} />
            {t('settings.railReset')}
          </Button>
        </span>
      )}
    >
      <div ref={listRef} data-setting="rail.layout">
        {rows.map((row) => {
          const key = rowKey(row);
          const slotKey = row.kind === 'item' && row.group ? `group:${row.group}` : key;
          const dragging = dragKey !== null && (key === dragKey || slotKey === dragKey);

          if (row.kind === 'group') {
            const slot = groups.find((s) => s.group === row.id)!;
            const count = rows.filter((r) => r.kind === 'item' && r.group === row.id).length;
            const label = nameOf(slot);
            const renameLabel = t('settings.railGroupRename', { name: label });
            const deleteLabel = t('settings.railGroupDelete', { name: label });
            return (
              <div
                key={key}
                data-rail-row={key}
                data-rail-slot={slotKey}
                className={`settings-setting-row rail-settings-row rail-settings-group${dragging ? ' rail-settings-dragging' : ''}`}
              >
                <span className="settings-row-name">
                  {grip(row)}
                  <GroupSymbol slot={slot} name={label} />
                  {renaming?.group === row.id ? (
                    <GroupNameField
                      initial={renaming.initial}
                      placeholder={defaultName(row.id)}
                      label={renameLabel}
                      onDone={(name) => finishRename(row.id, name)}
                    />
                  ) : (
                    <>
                      <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
                      <span className="rail-settings-quiet">
                        {t('settings.railGroupCount', { count })}
                      </span>
                    </>
                  )}
                </span>
                <div className="settings-row-control flex items-center gap-1.5">
                  {/* `TabIconButton` although they toggle nothing: as quiet as the eyes, and in their column. */}
                  <TabIconButton compact data-rail-rename={row.id} title={renameLabel} aria-label={renameLabel} onClick={() => setRenaming({ group: row.id, initial: label })}>
                    <Pencil size={14} />
                  </TabIconButton>
                  <TabIconButton compact title={deleteLabel} aria-label={deleteLabel} onClick={() => {
                    changeLayout((l) => removeGroup(l, row.id));
                    refocus('[data-rail-add]');
                  }}>
                    <Trash2 size={14} />
                  </TabIconButton>
                </div>
              </div>
            );
          }

          const item = RAIL_ITEMS[row.id];
          const label = t(item.labelKey);
          const hidden = layout.hidden.includes(row.id);
          const fixed = row.id === RAIL_ALWAYS_SHOWN;
          const eyeLabel = fixed ? t('settings.railAlwaysShown') : t(hidden ? 'settings.railShow' : 'settings.railHide', { name: label });
          return (
            <div
              key={key}
              data-rail-row={key}
              data-rail-slot={slotKey}
              className={`settings-setting-row rail-settings-row${row.group ? ' rail-settings-child' : ''}${hidden ? ' rail-settings-hidden' : ''}${dragging ? ' rail-settings-dragging' : ''}`}
            >
              <span className="settings-row-name">
                {grip(row)}
                <item.icon size={16} className="shrink-0" />
                <span className="min-w-0">{label}</span>
              </span>
              <div className="settings-row-control flex items-center gap-1.5">
                <div className="rail-settings-select w-36">
                  <FieldDropdown
                    variant="settings"
                    value={row.group ?? 'single'}
                    options={groupOptions}
                    onChange={(value) => changeLayout((l) => setItemGroup(l, row.id, value === 'single' ? null : value))}
                    align="right"
                    ariaLabel={t('settings.railPlace', { name: label })}
                  />
                </div>
                {/* Keeps its tooltip while disabled: why Settings has no eye to use. */}
                <TabIconButton
                  compact
                  disabled={fixed}
                  aria-pressed={hidden}
                  title={eyeLabel}
                  aria-label={eyeLabel}
                  onClick={() => changeLayout((l) => toggleHidden(l, row.id))}
                >
                  {hidden ? <EyeOff size={14} /> : <Eye size={14} />}
                </TabIconButton>
              </div>
            </div>
          );
        })}
      </div>
    </SettingsSection>
  );
}
