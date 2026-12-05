import { lazy, Suspense, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, CornerDownLeft, Link2, Moon, Plus, X, type LucideIcon } from 'lucide-react';
import { StackSectionContext, useAreaId, useOwnView } from '../layout/areas/AreaContext';
import ContextMenu, { type ContextMenuEntry } from '../ui/ContextMenu';
import ContextView from './stack/ContextView';
import { stackContentTitle } from './stack/stackTitles';
import { CONTEXT_KINDS, MAX_STACK_SECTIONS, type ContextKind, sameContent, type StackContent, type StackSection } from '../../lib/viewStacks';
import { AUX_VIEWS, TASKS_VIEW } from '../../lib/modules';
import { useDashboardStore } from '../../store/dashboardStore';
import {
  addStackSection, moveStackSection, removeStackSection, setStackSectionCollapsed, useStack,
} from '../../store/layoutStore';
import type { ActiveView } from '../../types';

const DashboardView = lazy(() => import('./DashboardView'));
const TasksView = lazy(() => import('./TasksView'));

/** The glyph of each context view in "Add view". */
const CONTEXT_ICONS: Record<ContextKind, LucideIcon> = { links: Link2, backlinks: CornerDownLeft, moon: Moon };

/**
 * A stack (`{ type: 'stack', id }`, `lib/viewStacks.ts`): several views in one
 * tab, one above the other, each under a head that folds it away, moves it or
 * takes it out. The open sections share the height; a folded one keeps its
 * head. Below them, "Add view" offers the dashboards, the tasks and the
 * context views.
 *
 * A list in a section is a list of its own (`StackSectionContext`): what is
 * clicked in it opens where the area's lists open — the linked area, else the
 * main one —, and it leaves the right side area to the area's page.
 */
export default function StackView() {
  const { t } = useTranslation();
  const areaId = useAreaId();
  const stackId = useOwnView().id;
  const stack = useStack(stackId);
  const [menu, setMenu] = useState<{ x: number; y: number; keyboard: boolean } | null>(null);
  const last = stack.sections.length - 1;
  if (!stackId) return null;

  return (
    <div className="stack-view h-full flex flex-col overflow-hidden">
      {stack.sections.map((section, index) => (
        <StackSectionView
          key={section.id}
          stackId={stackId}
          areaId={areaId}
          section={section}
          first={index === 0}
          last={index === last}
        />
      ))}
      {stack.sections.length === 0 && <p className="stack-empty">{t('stacks.empty')}</p>}
      {stack.sections.length < MAX_STACK_SECTIONS && (
        <div className="stack-add-row">
          <button
            type="button"
            className="stack-add"
            data-open={menu ? '' : undefined}
            onClick={(event) => {
              const box = event.currentTarget.getBoundingClientRect();
              setMenu({ x: box.left, y: box.bottom + 4, keyboard: event.detail === 0 });
            }}
          >
            <Plus size={14} />
            {t('stacks.addView')}
          </button>
        </div>
      )}
      {menu && (
        <AddSectionMenu stackId={stackId} sections={stack.sections} {...menu} onClose={() => setMenu(null)} />
      )}
    </div>
  );
}

/** The view a list section shows, as its own page would read it. */
function sectionView(content: StackContent): ActiveView | null {
  if (content.type === 'dashboard') return { type: 'dashboard', id: content.id };
  if (content.type === 'tasks') return { type: 'tasks' };
  return null;
}

function StackSectionView({ stackId, areaId, section, first, last }: {
  stackId: string;
  areaId: string;
  section: StackSection;
  first: boolean;
  last: boolean;
}) {
  const { t } = useTranslation();
  const dashboards = useDashboardStore((s) => s.dashboards);
  const title = stackContentTitle(t, section.content, dashboards);
  const open = !section.collapsed;
  const { content } = section;
  // One object per section content: the views inside compare their own view by identity (`takeNewForm`).
  const view = useMemo(() => sectionView(content), [content]);

  return (
    <section className={`stack-section${open ? ' stack-section--open' : ''}`} aria-label={title}>
      <div className="stack-section-head">
        <button
          type="button"
          className="sidebar-section-title stack-section-toggle"
          aria-expanded={open}
          onClick={() => setStackSectionCollapsed(stackId, section.id, open)}
        >
          {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          <span className="truncate">{title}</span>
        </button>
        <span className="stack-section-tools">
          <button type="button" className="stack-section-tool" disabled={first} title={t('stacks.moveUp')} aria-label={t('stacks.moveUp')}
            onClick={() => moveStackSection(stackId, section.id, -1)}>
            <ArrowUp size={12} />
          </button>
          <button type="button" className="stack-section-tool" disabled={last} title={t('stacks.moveDown')} aria-label={t('stacks.moveDown')}
            onClick={() => moveStackSection(stackId, section.id, 1)}>
            <ArrowDown size={12} />
          </button>
          <button type="button" className="stack-section-tool" title={t('stacks.remove')} aria-label={t('stacks.remove')}
            onClick={() => removeStackSection(stackId, section.id)}>
            <X size={12} />
          </button>
        </span>
      </div>
      {open && (
        <div className="stack-section-body">
          {content.type === 'context' ? (
            <div className="stack-context-body">
              <ContextView kind={content.id} areaId={areaId} />
            </div>
          ) : (
            <StackSectionContext.Provider value={view}>
              {/* Fallback null: the chunks are local, a spinner would only flicker. */}
              <Suspense fallback={null}>
                {content.type === 'dashboard' ? <DashboardView /> : <TasksView />}
              </Suspense>
            </StackSectionContext.Provider>
          )}
        </div>
      )}
    </section>
  );
}

/** What a stack can take: every dashboard, the tasks, the context views — those it shows already greyed out. */
function AddSectionMenu({ stackId, sections, x, y, keyboard, onClose }: {
  stackId: string;
  sections: readonly StackSection[];
  x: number;
  y: number;
  keyboard: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const dashboards = useDashboardStore((s) => s.dashboards);
  const shown = (content: StackContent) => sections.some((section) => sameContent(section.content, content));
  const entry = (content: StackContent, icon: ReactNode, separator = false): ContextMenuEntry => ({
    label: stackContentTitle(t, content, dashboards),
    icon,
    disabled: shown(content),
    separator,
    onClick: () => addStackSection(stackId, content),
  });
  const DashboardIcon = AUX_VIEWS.dashboard.icon;
  const TaskIcon = TASKS_VIEW.icon;
  const actions: ContextMenuEntry[] = [
    ...dashboards
      .filter((dashboard) => !dashboard.deleted_at)
      .map((dashboard) => entry({ type: 'dashboard', id: dashboard.id }, <DashboardIcon size={12} />)),
    entry({ type: 'tasks' }, <TaskIcon size={12} />, true),
    ...CONTEXT_KINDS.map((kind, index) => {
      const Icon = CONTEXT_ICONS[kind];
      return entry({ type: 'context', id: kind }, <Icon size={12} />, index === 0);
    }),
  ];
  return <ContextMenu x={x} y={y} actions={actions} onClose={onClose} focusFirst={keyboard} />;
}
