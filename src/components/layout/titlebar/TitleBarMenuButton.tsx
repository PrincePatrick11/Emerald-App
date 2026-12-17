import { useRef, useState, type ReactNode } from 'react';
import { useOutsideClick } from '../../../hooks/useOutsideClick';
import { claimMenuOpenKey } from '../../../lib/menuKeys';
import RailButton from '../../ui/RailButton';
import MenuDropdown, { type MenuNode } from './MenuDropdown';

interface Props {
  /** Tooltip and name for screen readers — the button shows only its icon. */
  label: string;
  icon: ReactNode;
  nodes: MenuNode[];
}

/**
 * An icon button of the title bar that opens a menu — in the same style as
 * Back, Forward and the magnifier next to it (`RailButton`).
 */
export default function TitleBarMenuButton({ label, icon, nodes }: Props) {
  const [open, setOpen] = useState(false);
  // Only a keyboard-opened menu pulls focus into its panel. Opening by mouse
  // must leave focus where it was, or Cut/Copy lose the editor's selection.
  const [focusPanelOnOpen, setFocusPanelOnOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useOutsideClick(open, () => setOpen(false), { refs: [rootRef], escape: true });

  return (
    <div ref={rootRef} className="relative flex items-center flex-shrink-0">
      <RailButton
        aria-haspopup="menu"
        aria-expanded={open}
        data-open={open || undefined}
        title={label}
        aria-label={label}
        // Cancelling mousedown keeps the editor's selection alive, so the
        // Edit menu's Cut and Copy still have something to act on.
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => { setFocusPanelOnOpen(false); setOpen(!open); }}
        onKeyDown={(e) => {
          if (claimMenuOpenKey(e)) { setFocusPanelOnOpen(true); setOpen(true); }
        }}
      >
        {icon}
      </RailButton>
      {open && (
        <MenuDropdown
          nodes={nodes}
          positionClass="top-full left-0 mt-1"
          onClose={() => setOpen(false)}
          autoFocus={focusPanelOnOpen}
        />
      )}
    </div>
  );
}
