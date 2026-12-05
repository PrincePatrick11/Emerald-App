import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { dashboardLabel } from '../../../lib/dashboards';
import { TASKS_VIEW } from '../../../lib/modules';
import type { StackContent } from '../../../lib/viewStacks';
import { dashboardOrAll, useDashboardStore } from '../../../store/dashboardStore';
import { useStack } from '../../../store/layoutStore';
import type { Dashboard } from '../../../types';

/**
 * The name of what a stack section shows — its head, the menu that adds it,
 * the stack's tab. A dashboard that is gone reads as "All entries", as its
 * list then shows.
 */
export function stackContentTitle(t: TFunction, content: StackContent, dashboards: readonly Dashboard[]): string {
  if (content.type === 'tasks') return t(TASKS_VIEW.navLabelKey);
  if (content.type === 'context') return t(`stacks.context.${content.id}`);
  const dashboard = dashboardOrAll(dashboards, content.id);
  return dashboard ? dashboardLabel(t, dashboard) : t('nav.allEntries');
}

/** The names of the sections of stack `id`, top to bottom. */
export function useStackTitles(id: string | undefined): string[] {
  const { t } = useTranslation();
  const stack = useStack(id);
  const dashboards = useDashboardStore((s) => s.dashboards);
  return stack.sections.map((section) => stackContentTitle(t, section.content, dashboards));
}
