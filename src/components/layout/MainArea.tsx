import { Suspense } from 'react';
import { selectAreaPage, useTabStore } from '../../store/tabStore';
import { VIEW_COMPONENTS } from './moduleViews';

/** The page area `areaId` shows — only its active one is mounted. */
export default function MainArea({ areaId }: { areaId: string }) {
  const activeType = useTabStore((s) => selectAreaPage(s, areaId).view.type);
  // Fall back to "All entries" instead of crashing, should an unknown type ever slip through —
  // parseSavedTabs filters saved tabs, but this is the last line of defence.
  const View = VIEW_COMPONENTS[activeType] ?? VIEW_COMPONENTS.dashboard;

  // Fallback null: the chunks are local and load in single-digit
  // milliseconds — a spinner would only flicker.
  return <Suspense fallback={null}><View /></Suspense>;
}
