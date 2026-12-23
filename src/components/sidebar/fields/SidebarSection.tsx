import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from '../../../lib/emeraldIconSet';
import { middleClickHandlers } from '../../../lib/mouseButtons';
import { openInNewTab } from '../../../store/tabStore';
import type { ActiveView } from '../../../types';
import { useAreaId } from '../../layout/areas/AreaContext';
import { usePersistedFlag } from '../../../hooks/usePersistedFlag';
import SidebarSectionHeader from './SidebarSectionHeader';
import { useStripSection } from '../../ui/PropertiesFrame';

/**
 * A collapsible section of the properties window, reading and editing alike:
 * properties, links, an entry's tasks, tags, blocks. Header with
 * chevron, label and an optional counter on the right; whether it is closed is remembered by
 * `storageKey` across all entries (a preference, not a working gesture).
 *
 * The sections stand one below the other without a divider; the spacing between
 * them is set by the caller (`PropertiesFrame`: `gap-5` in the body).
 *
 * The header sits 4px on the left and 6px on the right inside the edge (`pl-1 pr-1.5`),
 * so the centre of its 12px arrow is at 10px. That is where the icons of the
 * rows begin: `pl-[9px]` plus 1px, by which a 14px icon is
 * indented in its 16px column. On the right the values end 14px before the edge, where the counter
 * of the heading begins: the content is inset 2px with `mr-0.5`, the
 * rows with `pr-3`. So the hover area also ends 2px earlier on the right and
 * does not look wider than the arrow on the left.
 */
/** The body of a section — also of the header-less properties rows (`PropertiesSection`). */
export const SECTION_BODY_CLASS = 'mr-0.5 flex flex-col gap-px';

export default function SidebarSection({ storageKey, label, count, children }: {
  storageKey: string;
  label: string;
  count?: number;
  children: ReactNode;
}) {
  const [storedOpen, toggle] = usePersistedFlag(storageKey, true);
  // Opened on its own from the strip of a narrow area, a section is always open: folding it would leave an empty box.
  const alone = useStripSection() !== null;
  const open = alone || storedOpen;
  return (
    <section aria-label={label}>
      {alone
        ? <StripSectionTitle label={label} count={count} />
        : <SidebarSectionHeader label={label} open={open} onToggle={toggle} count={count} className="w-full pl-1 pr-1.5" />}
      {open && <div className={`${SECTION_BODY_CLASS} mt-1.5`}>{children}</div>}
    </section>
  );
}

/** The heading of a section opened from the strip: the section header's label and counter, without folding. */
export function StripSectionTitle({ label, count }: { label: string; count?: number }) {
  return (
    <div className="sidebar-section-title w-full pl-1 pr-1.5">
      {label}
      {count !== undefined && <span className="sidebar-section-count">{count}</span>}
    </div>
  );
}

/** Fixed 16px column before every row: emoji and lucide icon thus start at the same spot. */
export function RowIcon({ children }: { children: ReactNode }) {
  return <span className="sidebar-row-icon w-4 flex-shrink-0 flex items-center justify-center leading-none">{children}</span>;
}

/**
 * A property: icon and name on the left, value on the right. `muted` for an
 * empty value ("None", "Off"), which is quieter and not bold.
 */
export function SidebarPropertyRow({ icon, label, value, muted = false }: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  muted?: boolean;
}) {
  return (
    <div className="flex items-center gap-1.5 pl-[9px] pr-3 py-1.5 text-[13px] min-w-0">
      <RowIcon>{icon}</RowIcon>
      {/* The name stays whole up to half the row ("Moon phase" beside a long
          phase); only a longer one truncates. The value takes the rest. */}
      <span className="sidebar-prop-label flex-shrink-0 max-w-[50%] truncate" title={label}>{label}</span>
      {/* No `truncate` on the flex container itself: with `justify-end` it would cut
          off on the left. A text truncates at its end within its own span. */}
      <span className={`ml-auto min-w-0 flex items-center justify-end gap-1.5 ${muted ? 'sidebar-prop-value--muted' : 'sidebar-prop-value'}`}>
        {typeof value === 'string' ? <span className="min-w-0 truncate" title={value}>{value}</span> : value}
      </span>
    </div>
  );
}

/**
 * A clickable list row: a link, a block: icon, name, and on the right a quiet assignment (`meta`). Hover raises the
 * row as a surface; `active` marks the selected one.
 *
 * When editing, `action` attaches a button behind the row (the links:
 * `SidebarRowRemove`). The row is then a frame around two buttons, with the
 * main part carrying icon, name and assignment as the whole row otherwise would.
 *
 * `lead` puts a control of its own in the icon's place, before the row (a
 * task's tick): like `action` it makes the row a frame around buttons.
 * `done` strikes the name through and dims it, without the tooltip of `gone`.
 *
 * `gone` marks a row whose target no longer exists (a link to an entry in the
 * trash): its name is struck through and dimmed, like the chip in the text,
 * and the tooltip says why.
 *
 * `view` is the page the row stands for: a middle click opens it in a new tab.
 */
export function SidebarItemRow({
  icon, lead, label, meta, onClick, active = false, title: ownTitle, action, gone = false, done = false, view,
}: {
  icon?: ReactNode;
  lead?: ReactNode;
  label: string;
  meta?: string;
  onClick: () => void;
  active?: boolean;
  title?: string;
  action?: ReactNode;
  gone?: boolean;
  done?: boolean;
  view?: ActiveView;
}) {
  const { t } = useTranslation();
  const areaId = useAreaId();
  const middle = view && middleClickHandlers(() => openInNewTab(view, { area: areaId }));
  const title = gone ? t('properties.linkGoneHint') : ownTitle;
  // A done task looks as in the Tasks list; a gone link has a look of its own.
  const labelClass = `flex-1 min-w-0 truncate${gone ? ' link-gone-label' : done ? ' line-through text-subtle' : ''}`;
  const state = active ? ' sidebar-row--active' : '';
  const metaPart = meta
    ? <span className="sidebar-row-meta flex-shrink-0 max-w-[45%] truncate text-[11px]">{meta}</span>
    : null;
  if (action !== undefined || lead !== undefined) {
    return (
      // Without an `action` the main part's `pr-2` and the frame's `pr-1` match a plain row's `pr-3`.
      <div className={`sidebar-row flex items-center gap-1 h-8 pr-1 rounded-md text-[13px] min-w-0${state}`}>
        {lead !== undefined && <span className="flex items-center pl-[9px]"><RowIcon>{lead}</RowIcon></span>}
        <button
          type="button"
          onClick={onClick}
          {...middle}
          title={title}
          aria-pressed={active}
          className={`sidebar-row-main flex flex-1 min-w-0 h-full items-center gap-1.5 rounded-md text-left ${
            lead !== undefined ? 'pl-0.5' : 'pl-[9px]'} ${action !== undefined ? '' : 'pr-2'}`}
        >
          {lead === undefined && <RowIcon>{icon}</RowIcon>}
          <span className={labelClass}>{label}</span>
          {metaPart}
        </button>
        {action}
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      {...middle}
      title={title}
      aria-pressed={active}
      className={`sidebar-row flex items-center gap-1.5 w-full pl-[9px] pr-3 py-1.5 rounded-md text-[13px] text-left min-w-0${state}`}
    >
      <RowIcon>{icon}</RowIcon>
      <span className={labelClass}>{label}</span>
      {metaPart}
    </button>
  );
}

/**
 * The "×" at the end of a `SidebarItemRow` (`action`). Without `onClick` only
 * its space stays empty, so the assignments line up with those of the rows that have one.
 */
export function SidebarRowRemove({ title, onClick, icon }: {
  title: string;
  onClick?: () => void;
  /** Another icon than the "×" — the bin for a whole group of rows. */
  icon?: ReactNode;
}) {
  if (!onClick) return <span className="w-6 flex-shrink-0" />;
  return (
    <button type="button" onClick={onClick} className="sidebar-row-remove" title={title} aria-label={title}>
      {icon ?? <X size={14} />}
    </button>
  );
}

/** The empty state of a section, flush with the icons of the rows. */
export function SidebarEmpty({ children }: { children: ReactNode }) {
  return <p className="sidebar-empty pl-[9px] pr-3 py-1 text-[13px]">{children}</p>;
}
