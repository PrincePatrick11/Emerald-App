import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  BackgroundFields, EMPTY_BACKGROUND, hasBackground, parseCanvasBackground, type CanvasBackground,
} from '../editors/canvas';
import { blockBackground, BACKGROUND_ACTION } from '../../lib/blocks/toolkit';
import type { BlockInstance } from '../../lib/blocks/types';
import Modal from '../ui/Modal';
import { BLOCK_BACKGROUND_IMAGES, useBlockAction } from './toolkit';

/**
 * The background under a block's drawing (`blockBackground`, the sigil and
 * the bindrune): read and parsed for the view, and chosen with the type's
 * action "Background …" (`BACKGROUND_ACTION`) in the canvas editor's
 * background fields, in a dialog the view puts into its tree.
 *
 * `ready: false` ignores the action (a drawing that cannot store a picture
 * yet would not show the change). The dialog closes when editing ends, so it
 * does not come back with the next edit. `onChange` gets the new background,
 * `null` for none — the view writes it with `withBlockBackground` into its
 * latest block.
 */
export function useBlockBackground({ block, isEditing, title, ready = true, onChange }: {
  block: BlockInstance;
  isEditing: boolean;
  /** The dialog's title. */
  title: string;
  ready?: boolean;
  onChange: (background: CanvasBackground | null) => void;
}): { background: CanvasBackground | null; dialog: ReactNode } {
  const [choosing, setChoosing] = useState(false);
  useBlockAction(block.id, BACKGROUND_ACTION, () => { if (ready) setChoosing(true); });
  useEffect(() => { if (!isEditing) setChoosing(false); }, [isEditing]);
  const raw = blockBackground(block);
  const key = JSON.stringify(raw);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the key stands for the stored value
  const background = useMemo(() => parseCanvasBackground(raw), [key]);
  const dialog = choosing && isEditing ? (
    <Modal title={title} onClose={() => setChoosing(false)} widthClassName="w-auto max-w-full">
      <BackgroundFields
        value={background ?? EMPTY_BACKGROUND}
        onChange={(next) => onChange(hasBackground(next) ? next : null)}
        images={BLOCK_BACKGROUND_IMAGES}
      />
    </Modal>
  ) : null;
  return { background, dialog };
}
