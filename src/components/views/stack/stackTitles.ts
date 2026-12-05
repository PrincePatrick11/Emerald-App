import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { viewLabel } from '../../../lib/views';
import { TASKS_VIEW } from '../../../lib/modules';
import type { StackContent } from '../../../lib/viewStacks';
import { viewOrAll, useViewStore } from '../../../store/viewStore';
import { useStack } from '../../../store/layoutStore';
import type { View } from '../../../types';

/**
 * The name of what a stack section shows — its head, the menu that adds it,
 * the stack's tab. A view that is gone reads as "All entries", as its
 * list then shows.
 */
export function stackContentTitle(t: TFunction, content: StackContent, savedViews: readonly View[]): string {
  if (content.type === 'tasks') return t(TASKS_VIEW.navLabelKey);
  if (content.type === 'context') return t(`stacks.context.${content.id}`);
  const savedView = viewOrAll(savedViews, content.id);
  return savedView ? viewLabel(t, savedView) : t('nav.allEntries');
}

/** The names of the sections of stack `id`, top to bottom. */
export function useStackTitles(id: string | undefined): string[] {
  const { t } = useTranslation();
  const stack = useStack(id);
  const savedViews = useViewStore((s) => s.savedViews);
  return stack.sections.map((section) => stackContentTitle(t, section.content, savedViews));
}
