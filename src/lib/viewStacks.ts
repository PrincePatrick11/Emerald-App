import { isRecord } from './helpers';

/**
 * Stacks: one tab that shows several views one above the other, each under a
 * head of its own that folds it away — a dashboard's list, the tasks, or a
 * context view. A tab shows a stack as `{ type: 'stack', id }`; what is in it
 * lives here, in the layout (`Layout.stacks`), so it is kept with the layout
 * per vault on this machine. Without React and without a store.
 */

/**
 * The context views: they show something of the entry another area shows —
 * the linked one (`AreaLeaf.link`), else the one worked in last that shows an
 * entry (`selectContextSource` in `tabStore`).
 */
export const CONTEXT_KINDS = ['links', 'backlinks', 'moon'] as const;
export type ContextKind = (typeof CONTEXT_KINDS)[number];

/** What one section of a stack shows. */
export type StackContent =
  | { type: 'dashboard'; id: string }
  | { type: 'tasks' }
  | { type: 'context'; id: ContextKind };

export interface StackSection {
  id: string;
  content: StackContent;
  /** Folded to its head. */
  collapsed?: true;
}

export interface Stack {
  sections: StackSection[];
}

export const EMPTY_STACK: Stack = { sections: [] };

/** At most this many sections per stack — a stack shows them all at once. */
export const MAX_STACK_SECTIONS = 8;

export const createStackId = (): string => `stack-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
const createSectionId = (): string => `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

export function isContextKind(value: unknown): value is ContextKind {
  return typeof value === 'string' && (CONTEXT_KINDS as readonly string[]).includes(value);
}

export function sameContent(a: StackContent, b: StackContent): boolean {
  return a.type === b.type && ('id' in a ? a.id : null) === ('id' in b ? b.id : null);
}

/** `stack` with a section showing `content` at the end; `stack` itself if it shows it already or is full. */
export function withSection(stack: Stack, content: StackContent): Stack {
  if (stack.sections.length >= MAX_STACK_SECTIONS || stack.sections.some((s) => sameContent(s.content, content))) return stack;
  return { sections: [...stack.sections, { id: createSectionId(), content }] };
}

export function withoutSection(stack: Stack, sectionId: string): Stack {
  const sections = stack.sections.filter((s) => s.id !== sectionId);
  return sections.length === stack.sections.length ? stack : { sections };
}

export function withSectionCollapsed(stack: Stack, sectionId: string, collapsed: boolean): Stack {
  let changed = false;
  const sections = stack.sections.map((section) => {
    if (section.id !== sectionId || !!section.collapsed === collapsed) return section;
    changed = true;
    const { collapsed: _collapsed, ...rest } = section;
    return collapsed ? { ...rest, collapsed: true as const } : rest;
  });
  return changed ? { sections } : stack;
}

/** `stack` with section `sectionId` moved one place up (-1) or down (1). */
export function withSectionMoved(stack: Stack, sectionId: string, delta: -1 | 1): Stack {
  const from = stack.sections.findIndex((s) => s.id === sectionId);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= stack.sections.length) return stack;
  const sections = stack.sections.slice();
  [sections[from], sections[to]] = [sections[to], sections[from]];
  return { sections };
}

// ---------------------------------------------------------------------------
// Saving

function savedContent(raw: unknown): StackContent | null {
  if (!isRecord(raw)) return null;
  if (raw.type === 'tasks') return { type: 'tasks' };
  if (raw.type === 'dashboard' && typeof raw.id === 'string' && raw.id) return { type: 'dashboard', id: raw.id };
  if (raw.type === 'context' && isContextKind(raw.id)) return { type: 'context', id: raw.id };
  return null;
}

/** A saved stack, checked rather than trusted: unreadable sections drop out. */
export function parseSavedStack(raw: unknown): Stack | null {
  if (!isRecord(raw) || !Array.isArray(raw.sections)) return null;
  const sections: StackSection[] = [];
  const seen = new Set<string>();
  for (const item of raw.sections.slice(0, MAX_STACK_SECTIONS)) {
    if (!isRecord(item) || typeof item.id !== 'string' || !item.id || seen.has(item.id)) continue;
    const content = savedContent(item.content);
    if (!content || sections.some((s) => sameContent(s.content, content))) continue;
    seen.add(item.id);
    sections.push(item.collapsed === true ? { id: item.id, content, collapsed: true } : { id: item.id, content });
  }
  return { sections };
}

export function parseSavedStacks(raw: unknown): Record<string, Stack> {
  const stacks: Record<string, Stack> = {};
  if (!isRecord(raw)) return stacks;
  for (const [id, value] of Object.entries(raw)) {
    const stack = parseSavedStack(value);
    if (stack) stacks[id] = stack;
  }
  return stacks;
}
