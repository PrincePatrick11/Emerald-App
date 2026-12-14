import type { ReactNode } from 'react';
import FilterList, { type FilterChip } from './FilterList';
import { SidebarGroup } from './SidebarColumn';

/** One more filter list below the primary one, with its own heading. */
export interface FilterGroup {
  label: string;
  chips: FilterChip[];
  selected: string[];
  onToggle: (value: string) => void;
  /** Renders an "All" row before the values, as `onAllChips` does. */
  onAll?: () => void;
  allCount?: number;
}

export interface FilterPanelProps {
  chipLabel?: string;
  chips?: FilterChip[];
  selectedChips?: string[];
  onChipToggle?: (value: string) => void;
  /** Renders an "All" row before the values: active when the selection is empty,
   *  a click clears it (= show everything). */
  onAllChips?: () => void;
  /** Count next to "All": the list after the search, without this filter. */
  allChipsCount?: number;

  /** Further filter lists, each under its own heading, in this order (tasks:
   *  category, priority, tags, due date). A list without chips is left out. */
  groups?: FilterGroup[];

  /** Last, under its own heading: a filter that is no list of chips (the entries' conditions on block values). */
  extra?: { label: string; content: ReactNode };
}

export default function FilterPanel({
  chipLabel,
  chips,
  selectedChips = [],
  onChipToggle,
  onAllChips,
  allChipsCount,
  groups = [],
  extra,
}: FilterPanelProps) {
  return (
    // Groups stacked, without their own px/bg: the head's "Filter"
    // menu (`ViewHeader`) provides the indentation.
    <div className="flex flex-col gap-4">
      {/* Primary filters (category / moon phase / module) */}
      {chips && chips.length > 0 && onChipToggle && (
        <FilterList
          label={chipLabel}
          chips={chips}
          selected={selectedChips}
          onToggle={onChipToggle}
          onAll={onAllChips}
          allCount={allChipsCount}
        />
      )}

      {groups.filter((group) => group.chips.length > 0).map((group) => (
        <FilterList
          key={group.label}
          label={group.label}
          chips={group.chips}
          selected={group.selected}
          onToggle={group.onToggle}
          onAll={group.onAll}
          allCount={group.allCount}
        />
      ))}

      {extra && <SidebarGroup label={extra.label}>{extra.content}</SidebarGroup>}
    </div>
  );
}
