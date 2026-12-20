import { create } from 'zustand';
import type { BlockInstance } from '../lib/blocks/types';

/**
 * The bridge between the `BlockStack` in the page and the block list
 * in the properties window. The two are sibling trees and do not know
 * each other — the same reason `uiStore.editActions` exists.
 *
 * The stack publishes its block structure here (on every
 * structural change, not per keystroke) and the few handles others use:
 * jumping to a block, a type's action (the properties' "Actions" while
 * reading), and the live blocks for inserting a template. The list itself
 * changes nothing in the entry.
 *
 * In memory only, never persisted — the truth is the entry's content.
 */
export interface BlockStackApi {
  /** Scroll to the block and highlight it briefly. */
  reveal: (id: string) => void;
  /** Carry out an action of the block's type (`BlockTypeDef.actions`) — through its mounted view. */
  runAction: (id: string, actionId: string) => void;
  /** The blocks with the live HTML of the text blocks — the session's `blocks` lags behind while typing. */
  liveBlocks: () => BlockInstance[];
}

export interface BlockSession {
  /** The entry the stack belongs to — the sidebar only shows the matching session. */
  entryId: string;
  /** Structure state; the `html` in it is the state at the last structural change. */
  blocks: BlockInstance[];
  isEditing: boolean;
  /** Ineffective after the stack is torn down — a stale call does not reach a foreign entry. */
  api: BlockStackApi;
}

interface BlockSessionState {
  /** Per area: every area has its own page and its own properties window. */
  sessions: Record<string, BlockSession>;
  publish: (areaId: string, session: BlockSession) => void;
  /** Clears only if the area's session still belongs to this stack — a new one may already have taken over. */
  clear: (areaId: string, api: BlockStackApi) => void;
}

export const useBlockSessionStore = create<BlockSessionState>((set, get) => ({
  sessions: {},
  publish: (areaId, session) => set({ sessions: { ...get().sessions, [areaId]: session } }),
  clear: (areaId, api) => {
    const { sessions } = get();
    const session = sessions[areaId];
    if (session?.api !== api) return;
    const rest = { ...sessions };
    delete rest[areaId];
    set({ sessions: rest });
  },
}));

/** The block session of area `areaId`, if its page has a block stack. */
export function useAreaBlockSession(areaId: string): BlockSession | null {
  return useBlockSessionStore((s) => s.sessions[areaId] ?? null);
}

/** The stack editing entry `entryId`, in whichever area — one record is edited in one place. */
export function editingSessionOf(entryId: string): BlockSession | null {
  return Object.values(useBlockSessionStore.getState().sessions).find((s) => s.entryId === entryId && s.isEditing) ?? null;
}
