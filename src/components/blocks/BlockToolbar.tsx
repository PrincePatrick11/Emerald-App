import { Fragment, useLayoutEffect, useRef, useState, type MouseEvent, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { EyeOff, MoreHorizontal, SlidersHorizontal } from 'lucide-react';
import { ToolbarBtn, ToolbarDivider, ToolbarGroup } from '../editors/shared/toolbarParts';
import PopoverButton from '../editors/shared/PopoverButton';
import type { BlockGlyph as GlyphSource, BlockSettingDef, BlockSettingValue } from '../../lib/blocks/blockType';
import BlockGlyph from './BlockGlyph';
import IconSwitchGroup from './IconSwitchGroup';

type ToggleDef = Extract<BlockSettingDef, { kind: 'toggle' }>;
type SelectDef = Extract<BlockSettingDef, { kind: 'select' }>;

/** The bar's groups in the order of the settings: each choice alone, switches side by side. */
type SettingGroup = { kind: 'toggles'; defs: ToggleDef[] } | { kind: 'select'; def: SelectDef };

/** How a switch shows: its icon, its symbol or its label. */
const switchLook = (def: ToggleDef) => (def.icon ? 'icon' : def.symbol ? 'symbol' : 'word');

/**
 * Consecutive switches share one group; runs of switches with icons, with
 * symbols and with words are groups of their own, so the looks do not mix.
 */
function groupSettings(defs: readonly BlockSettingDef[]): SettingGroup[] {
  const groups: SettingGroup[] = [];
  for (const def of defs) {
    if (def.kind === 'select') {
      groups.push({ kind: 'select', def });
      continue;
    }
    const last = groups[groups.length - 1];
    if (last?.kind === 'toggles' && switchLook(last.defs[0]) === switchLook(def)) last.defs.push(def);
    else groups.push({ kind: 'toggles', defs: [def] });
  }
  return groups;
}

type OnChange = (def: BlockSettingDef, value: BlockSettingValue) => void;

/**
 * The floating bar of a block while editing (`BlockFrame` places it at the
 * block's top right, shown on hover and focus), the same for every type and
 * drawn by none: the block's icon and name | the display choices its type
 * offers (alignment, size, read view — `display.ts`) | the type's own
 * settings (`BlockTypeDef.settings`) | the block's menu. Built from the text
 * editor's bar parts (`toolbarParts.tsx`): groups apart by a divider, a switch
 * a button active while on — its `symbol` if it has one, with the label as
 * tooltip and accessible name —, switches with an `icon` the icon switches of
 * a field's uses in the builder (`IconSwitchGroup`), a choice a group with one button per option
 * (its icon if it has one, else its label). The bar only reports the new
 * value; the stack writes it into the live block, so Cancel rolls it back.
 *
 * It stays on one line, as wide as its block at most. What does not fit —
 * settings taken from the end, a choice always whole — moves into a small
 * panel behind a button before the menu ("More settings"), grouped the same
 * way; the rule is the same for every block (`useFittingCount`).
 */
export default function BlockToolbar({
  icon, name, hidden, displayDefs, settingDefs, values, onChange, onOpenMenu,
}: {
  icon: GlyphSource;
  /** What the type calls the block — its own title stands above the block. */
  name: string;
  hidden: boolean;
  displayDefs: readonly BlockSettingDef[];
  settingDefs: readonly BlockSettingDef[];
  /** The values of both kinds of settings, by key. */
  values: Record<string, BlockSettingValue>;
  onChange: OnChange;
  onOpenMenu: (e: MouseEvent) => void;
}) {
  const { t } = useTranslation();
  const barRef = useRef<HTMLDivElement>(null);
  const all = [...displayDefs, ...settingDefs];
  const shown = useFittingCount(barRef, all.length, hidden);
  const isShown = (def: BlockSettingDef) => all.indexOf(def) < shown;
  const sections = [displayDefs.filter(isShown), settingDefs.filter(isShown)].filter((defs) => defs.length > 0);
  const moved = [displayDefs.filter((d) => !isShown(d)), settingDefs.filter((d) => !isShown(d))].filter((defs) => defs.length > 0);
  return (
    <div ref={barRef} role="toolbar" aria-label={t('blocks.settings')} className="block-toolbar editor-selection-menu">
      <span className="block-toolbar-name">
        <BlockGlyph icon={icon} />
        <span className="block-toolbar-label">{name}</span>
        {hidden && (
          <span className="block-toolbar-hidden" title={t('blocks.hiddenHint')} aria-label={t('blocks.hiddenHint')}>
            <EyeOff size={12} />
          </span>
        )}
      </span>
      {sections.map((defs) => (
        <Fragment key={defs[0].key}>
          <ToolbarDivider />
          <SettingGroups defs={defs} values={values} onChange={onChange} />
        </Fragment>
      ))}
      {moved.length > 0 && (
        <>
          <ToolbarDivider />
          <PopoverButton icon={<SlidersHorizontal size={14} />} title={t('blocks.moreSettings')} active={false} opensTowardsStart>
            {() => (
              <div className="block-toolbar-more">
                {moved.map((defs, i) => (
                  <Fragment key={defs[0].key}>
                    {i > 0 && <ToolbarDivider />}
                    <SettingGroups defs={defs} values={values} onChange={onChange} />
                  </Fragment>
                ))}
              </div>
            )}
          </PopoverButton>
        </>
      )}
      <ToolbarDivider />
      <ToolbarBtn onClick={onOpenMenu} title={t('blocks.actions')} ariaLabel={t('blocks.actions')}>
        <MoreHorizontal size={14} />
      </ToolbarBtn>
    </div>
  );
}

/**
 * How many of `total` settings the bar shows on one line. It starts with all;
 * after each render in which the bar's content overflows, one setting moves
 * out — repeated before the browser paints, until the rest fits. When the
 * block's width changes, or the settings do, it starts again with all — a
 * width change while "More settings" is open only once the panel closes, as
 * starting over would close it under the pointer.
 * The same when `startOver` changes (the hidden mark takes or frees room).
 * A bar that is not laid out (hidden while dragging, or while a popover of
 * the text toolbar is open) measures nothing and keeps its count; it counts
 * again once it is laid out.
 */
function useFittingCount(barRef: RefObject<HTMLDivElement | null>, total: number, startOver: unknown): number {
  const [shown, setShown] = useState(total);
  const [epoch, setEpoch] = useState(0);
  useLayoutEffect(() => { setShown(total); }, [total, epoch, startOver]);
  useLayoutEffect(() => {
    const bar = barRef.current;
    if (!bar || shown === 0 || bar.clientWidth === 0) return;
    if (bar.scrollWidth > bar.clientWidth + 1) setShown(shown - 1);
  });
  useLayoutEffect(() => {
    const bar = barRef.current;
    const frame = bar?.parentElement;
    if (!bar || !frame) return;
    let width = frame.clientWidth;
    // A width change while the panel is open waits until it closes.
    let pending = false;
    const panelOpen = () => !!bar.querySelector('.editor-toolbar-popover');
    let laidOut = bar.clientWidth > 0;
    const resize = new ResizeObserver(() => {
      const nowLaidOut = bar.clientWidth > 0;
      const shownAgain = nowLaidOut && !laidOut;
      laidOut = nowLaidOut;
      if (shownAgain) { setEpoch((n) => n + 1); return; }
      if (frame.clientWidth === width) return;
      width = frame.clientWidth;
      if (panelOpen()) pending = true;
      else setEpoch((n) => n + 1);
    });
    const panel = new MutationObserver(() => {
      if (!pending || panelOpen()) return;
      pending = false;
      setEpoch((n) => n + 1);
    });
    resize.observe(frame);
    resize.observe(bar);
    panel.observe(bar, { childList: true, subtree: true });
    return () => { resize.disconnect(); panel.disconnect(); };
  }, [barRef]);
  return Math.min(shown, total);
}

/**
 * A block's settings outside its floating bar — under its row in the
 * properties' block list (a block whose type offers where it shows): the same
 * groups and parts, on the formatting bar's surface (`.editor-toolbar`).
 * The panel is narrow and wraps them, so its stylesheet drops the dividers
 * for a gap.
 */
export function BlockSettingsRow({ defs, values, onChange }: {
  defs: readonly BlockSettingDef[];
  values: Record<string, BlockSettingValue>;
  onChange: OnChange;
}) {
  const { t } = useTranslation();
  return (
    <div role="group" aria-label={t('blocks.settings')} className="editor-toolbar block-settings-bar">
      <SettingGroups defs={defs} values={values} onChange={onChange} />
    </div>
  );
}

/** Settings as groups of the bar, apart by dividers. */
function SettingGroups({ defs, values, onChange }: {
  defs: readonly BlockSettingDef[];
  values: Record<string, BlockSettingValue>;
  onChange: OnChange;
}) {
  return (
    <>
      {groupSettings(defs).map((group, i) => (
        <Fragment key={group.kind === 'select' ? group.def.key : group.defs[0].key}>
          {i > 0 && <ToolbarDivider />}
          {group.kind === 'select'
            ? <ChoiceGroup def={group.def} value={values[group.def.key]} onChange={onChange} />
            : <SwitchGroup defs={group.defs} values={values} onChange={onChange} />}
        </Fragment>
      ))}
    </>
  );
}

/** A choice: one button per option, the chosen one active; named after the setting. An option with an icon shows it, its label as tooltip. */
function ChoiceGroup({ def, value, onChange }: {
  def: SelectDef;
  value: BlockSettingValue | undefined;
  onChange: OnChange;
}) {
  const { t } = useTranslation();
  return (
    // Names the choice for assistive tech; `ToolbarGroup` takes no label.
    <div role="group" aria-label={t(def.labelKey)} className="contents">
      <ToolbarGroup>
        {def.options.map((option) => {
          const label = t(option.labelKey);
          const Icon = option.icon;
          return (
            <ToolbarBtn
              key={option.value}
              toggle
              active={value === option.value}
              title={Icon ? label : undefined}
              ariaLabel={Icon ? label : undefined}
              onClick={() => onChange(def, option.value)}
            >
              {Icon ? <Icon size={14} /> : <span className="editor-toolbar-btn-label">{label}</span>}
            </ToolbarBtn>
          );
        })}
      </ToolbarGroup>
    </div>
  );
}

/** Switches side by side, each active while on: its icon, its symbol (label as tooltip and name) or its label. */
function SwitchGroup({ defs, values, onChange }: {
  defs: readonly ToggleDef[];
  values: Record<string, BlockSettingValue>;
  onChange: OnChange;
}) {
  const { t } = useTranslation();
  if (defs[0].icon) {
    return (
      <IconSwitchGroup
        label={t('blocks.settings')}
        switches={defs.map((def) => ({
          key: def.key,
          icon: def.icon!,
          title: def.hintKey ? `${t(def.labelKey)} — ${t(def.hintKey)}` : t(def.labelKey),
          on: values[def.key] === true,
        }))}
        onToggle={(key, on) => {
          const def = defs.find((d) => d.key === key);
          if (def) onChange(def, on);
        }}
      />
    );
  }
  return (
    <ToolbarGroup>
      {defs.map((def) => {
        const label = t(def.labelKey);
        const on = values[def.key] === true;
        const { symbol } = def;
        return (
          <ToolbarBtn
            key={def.key}
            toggle
            active={on}
            title={symbol ? label : undefined}
            ariaLabel={symbol ? label : undefined}
            onClick={() => onChange(def, !on)}
          >
            {symbol
              ? <span className="block-settings-symbol" aria-hidden="true">{symbol}</span>
              : <span className="editor-toolbar-btn-label">{label}</span>}
          </ToolbarBtn>
        );
      })}
    </ToolbarGroup>
  );
}
