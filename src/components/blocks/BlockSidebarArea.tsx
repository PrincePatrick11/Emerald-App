import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { EyeOff, Puzzle } from '../../lib/emeraldIconSet';
import { fromBlockTitle } from '../ui/FromBlockMark';
import SidebarSection, { RowIcon, SidebarItemRow } from '../sidebar/fields/SidebarSection';
import { useAreaId, useOwnView } from '../layout/areas/AreaContext';
import { useAreaBlockSession, type BlockSession } from '../../store/blockSessionStore';
import BlockGlyph from './BlockGlyph';
import { blockActionsOf, isOutOfText } from '../../lib/blocks/blockTypes';
import { blockIcon, blockLabel, isBlockHidden } from '../../lib/blocks/blockAttrs';
import { blockAsideReason } from './blockActions';

/** Open/closed state of the blocks. */
const OPEN_KEY = 'blocks-sidebar-open';
/** Open/closed state of the blocks' actions while reading. */
const ACTIONS_OPEN_KEY = 'blocks-sidebar-actions-open';

/** The read actions of the blocks standing in the text, one per action and block. */
function readActionsOf(session: BlockSession) {
  return session.blocks
    .filter((block) => !isBlockHidden(block) && !isOutOfText(block))
    .flatMap((block) => blockActionsOf(block, { reading: true }).map((action) => ({ block, action })));
}

/** The session of the area's open entry, or `null` while there is none. */
function useEntrySession(): BlockSession | null {
  const activeViewId = useOwnView().id;
  const session = useAreaBlockSession(useAreaId());
  return session && session.entryId === activeViewId ? session : null;
}

/**
 * Whether the Blocks section has anything to show for the open entry: a block,
 * or while reading an action. The strip leaves its icon out otherwise, so it
 * never opens an empty section.
 */
export function useBlocksSectionShows(): boolean {
  const session = useEntrySession();
  if (!session) return false;
  return session.blocks.length > 0 || (!session.isEditing && readActionsOf(session).length > 0);
}

/**
 * The blocks of the open entry in its properties window, the same in reading
 * and editing: a list to jump by. A click scrolls to the block. A block that
 * does not stand in the text — hidden, or kept in the properties — shows the
 * crossed-out eye, and a click on it does nothing. Ordering, hiding,
 * renaming and every setting are at the block itself, in its header and its
 * settings field.
 *
 * Goes through the API the `BlockStack` publishes in the `blockSessionStore`;
 * the list never changes the entry.
 */
export default function BlockSidebarArea() {
  const { t } = useTranslation();
  const session = useEntrySession();
  if (!session || session.blocks.length === 0) return null;
  return (
    <SidebarSection storageKey={OPEN_KEY} label={t('blocks.sidebarTitle')} count={session.blocks.length}>
      {session.blocks.map((block) => {
        const icon = <BlockGlyph icon={blockIcon(block) ?? Puzzle} size={14} />;
        const label = blockLabel(t, block);
        const aside = blockAsideReason(t, block);
        if (aside !== null) return <AsideBlockRow key={block.id} icon={icon} label={label} reason={aside} />;
        return (
          <SidebarItemRow
            key={block.id}
            icon={icon}
            label={label}
            title={t('blocks.jumpTo')}
            onClick={() => session.api.reveal(block.id)}
          />
        );
      })}
    </SidebarSection>
  );
}

/**
 * A block that does not stand in the text, in the list: quiet, the crossed-out
 * eye at its end, nothing to click — it has nowhere to jump to. Measured like
 * `SidebarItemRow` (`h-8`, `pl-[9px] pr-3`).
 */
function AsideBlockRow({ icon, label, reason }: { icon: ReactNode; label: string; reason: string }) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-1.5 w-full h-8 pl-[9px] pr-3 rounded-md text-[13px] min-w-0" title={t('blocks.asideRowTitle', { reason })}>
      <RowIcon>{icon}</RowIcon>
      <span className="flex-1 min-w-0 truncate text-muted">{label}</span>
      <span className="text-subtle flex-shrink-0 flex items-center" aria-label={reason} role="img"><EyeOff size={14} /></span>
    </div>
  );
}

/**
 * The blocks' actions while reading (`BlockTypeDef.actions` with `inRead`),
 * in a section of the properties panel of their own: one row per action and
 * block, like the panel's other rows. Where several blocks offer the same
 * action, each row names its block; the tooltip always does. Carried out by
 * the block's view in the stack (`api.runAction`). While editing they are in
 * the block's settings field and its menu.
 */
export function BlockReadActions() {
  const { t } = useTranslation();
  const session = useEntrySession();
  if (!session || session.isEditing) return null;
  const rows = readActionsOf(session).map(({ block, action }) => ({ block, action, name: blockLabel(t, block) }));
  if (rows.length === 0) return null;
  return (
    <SidebarSection storageKey={ACTIONS_OPEN_KEY} label={t('blocks.actionsTitle')} count={rows.length}>
      {rows.map(({ block, action, name }) => {
        const Icon = action.icon;
        // Several rows of the same action name their block; blocks of the same name are numbered.
        const same = rows.filter((r) => r.action.labelKey === action.labelKey);
        const namesakes = same.filter((r) => r.name === name);
        const meta = same.length < 2 ? undefined
          : namesakes.length < 2 ? name
            : `${name} ${namesakes.findIndex((r) => r.block.id === block.id) + 1}`;
        return (
          <SidebarItemRow
            key={`${block.id}:${action.id}`}
            icon={<Icon size={14} />}
            label={t(action.labelKey)}
            meta={meta}
            title={fromBlockTitle(t, meta ?? name)}
            onClick={() => session.api.runAction(block.id, action.id)}
          />
        );
      })}
    </SidebarSection>
  );
}
