import { Suspense, useEffect, useState } from 'react';
import { selectAreaPage, useTabStore } from '../../store/tabStore';
import { VIEW_COMPONENTS } from './moduleViews';

/** How long a page may take to load before the placeholder shows. */
const PLACEHOLDER_DELAY_MS = 150;

/**
 * What an area shows while its page's code is still loading (a view opened
 * the first time): the shape of a page head, faint and still. It comes only
 * after a moment — a timer, not a CSS delay, which "Reduce motion" would
 * drop — so a page that loads at once never flickers it.
 */
function PagePlaceholder() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setShown(true), PLACEHOLDER_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);
  if (!shown) return null;
  return (
    <div className="page-placeholder" aria-hidden>
      <div className="page-placeholder-bar page-placeholder-head" />
      <div className="page-placeholder-bar page-placeholder-title" />
      <div className="page-placeholder-bar page-placeholder-row" />
      <div className="page-placeholder-bar page-placeholder-row" />
      <div className="page-placeholder-bar page-placeholder-row" />
    </div>
  );
}

/** The page area `areaId` shows — only its active one is mounted. */
export default function MainArea({ areaId }: { areaId: string }) {
  const activeType = useTabStore((s) => selectAreaPage(s, areaId).view.type);
  // Fall back to "All entries" instead of crashing, should an unknown type ever slip through —
  // parseSavedTabs filters saved tabs, but this is the last line of defence.
  const View = VIEW_COMPONENTS[activeType] ?? VIEW_COMPONENTS.view;

  return <Suspense fallback={<PagePlaceholder />}><View /></Suspense>;
}
