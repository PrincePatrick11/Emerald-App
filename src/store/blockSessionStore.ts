import { create } from 'zustand';
import type { BlockSettingDef, BlockSettingValue } from '../lib/blocks/blockType';
import type { BlockAttrName, BlockInstance } from '../lib/blocks/types';

/**
 * The bridge between the `BlockStack` in the page and the block management
 * in the properties window. The two are sibling trees and do not know
 * each other — the same reason `uiStore.editActions` exists.
 *
 * The stack publishes its block structure here (on every
 * structural change, not per keystroke) and the handles the sidebar uses to
 * operate it. Every change thus runs through the stack and ends up in
 * the content: Cancel reverts it along with the text.
 *
 * In memory only, never persisted — the truth is the entry's content.
 */
export interface BlockStackApi {
  /** Insert a new block from a preset (`BLOCK_PRESETS`) at `index`. */
  insert: (index: number, presetId: string) => void;
  duplicate: (id: string) => void;
  remove: (id: string) => void;
  reorder: (ids: string[]) => void;
  /** Set an instance attribute from `BLOCK_ATTR`; `null` removes it. */
  setAttr: (id: string, name: BlockAttrName, value: string | null) => void;
  /** Replace the whole block — sidebar sections whose type also writes fallback HTML. */
  update: (id: string, next: BlockInstance) => void;
  /** Scroll to the block and highlight it briefly. */
  reveal: (id: string) => void;
  /** Carry out an action of the block's type (`BlockTypeDef.actions`) — through its mounted view. */
  runAction: (id: string, actionId: string) => void;
  /** Set one of the type's settings (`BlockTypeDef.settings`) in the live block; the active option again is no change. */
  setSetting: (id: string, def: BlockSettingDef, value: BlockSettingValue) => void;
  /** The blocks with the live HTML of the text blocks — the session's `blocks` lags behind while typing. */
  liveBlocks: () => BlockInstance[];
}

export interface BlockSession {
  /** New per mount of the stack — the sidebar resets its own state with it (Cancel remounts). */
  sessionId: string;
  /** The entry the stack belongs to — the sidebar only shows the matching session. */
  entryId: string;
  /** Structure state; the `html` in it is the state at the last structural change. */
  blocks: BlockInstance[];
  isEditing: boolean;
  /** Ineffective after the stack is torn down — a stale call does not reach a foreign entry. */
  api: BlockStackApi;
}

/**
 * The block selected in the sidebar's management list, with its settings
 * expanded below the row. `sessionId` ties it to one mount of the stack, so a
 * selection never outlives a Cancel remount or an entry switch. `revealInSidebar`
 * is a one-time request, set when the stack selected a new block while the
 * sidebar was open: the sidebar opens its blocks section, scrolls the row into
 * view and clears the flag.
 */
export interface BlockSelection {
  sessionId: string;
  blockId: string;
  revealInSidebar: boolean;
}

interface BlockSessionState {
  /** Per area: every area has its own page and its own properties window. */
  sessions: Record<string, BlockSession>;
  selection: BlockSelection | null;
  publish: (areaId: string, session: BlockSession) => void;
  /** Clears only if the area's session still belongs to this stack — a new one may already have taken over. */
  clear: (areaId: string, api: BlockStackApi) => void;
  select: (selection: BlockSelection | null) => void;
}

export const useBlockSessionStore = create<BlockSessionState>((set, get) => ({
  sessions: {},
  selection: null,
  publish: (areaId, session) => set({ sessions: { ...get().sessions, [areaId]: session } }),
  clear: (areaId, api) => {
    const { sessions, selection } = get();
    const session = sessions[areaId];
    if (session?.api !== api) return;
    const rest = { ...sessions };
    delete rest[areaId];
    set({ sessions: rest, selection: selection?.sessionId === session.sessionId ? null : selection });
  },
  select: (selection) => set({ selection }),
}));

/** The block session of area `areaId`, if its page has a block stack. */
export function useAreaBlockSession(areaId: string): BlockSession | null {
  return useBlockSessionStore((s) => s.sessions[areaId] ?? null);
}

/** The stack editing entry `entryId`, in whichever area — one record is edited in one place. */
export function editingSessionOf(entryId: string): BlockSession | null {
  return Object.values(useBlockSessionStore.getState().sessions).find((s) => s.entryId === entryId && s.isEditing) ?? null;
}

/** The block selected in this session, if any. */
export function useSelectedBlockId(sessionId: string): string | null {
  return useBlockSessionStore((s) => (s.selection?.sessionId === sessionId ? s.selection.blockId : null));
}
