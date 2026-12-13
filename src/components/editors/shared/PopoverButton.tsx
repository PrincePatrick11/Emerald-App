import { useRef, useState, type ReactNode } from 'react';
import { useOutsideClick } from '../../../hooks/useOutsideClick';
import { ToolbarBtn } from './toolbarParts';

/**
 * A toolbar button with a small panel hanging under it (`.editor-toolbar-popover`),
 * for the editors' bars. A click elsewhere or Escape closes it, and so can the
 * panel itself through `close`; `onDismiss` runs then, to give the focus back
 * to the editor. A button in the right half of its bar opens the panel towards
 * the left, so it stays on the sheet; `opensTowardsStart` says so for a button known to
 * sit at its bar's end (a bar that is not an `.editor-toolbar`).
 */
export default function PopoverButton({ icon, title, active, onDismiss, opensTowardsStart = false, children }: {
  icon: ReactNode;
  title: string;
  active: boolean;
  onDismiss?: () => void;
  opensTowardsStart?: boolean;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [towardsStart, setTowardsStart] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const close = () => setOpen(false);
  // Escape in the capture phase: it closes the popover only, not a `Modal` around the editor.
  useOutsideClick(open, () => { close(); onDismiss?.(); }, { refs: [ref], escape: 'capture' });

  const toggle = () => {
    if (!open) {
      const button = ref.current?.getBoundingClientRect();
      const bar = ref.current?.parentElement?.closest('.editor-toolbar')?.getBoundingClientRect();
      setTowardsStart(opensTowardsStart || (!!button && !!bar && button.left + button.width / 2 > bar.left + bar.width / 2));
    }
    setOpen((v) => !v);
  };

  return (
    <div ref={ref} className="relative">
      <ToolbarBtn onClick={toggle} active={active || open} title={title}>
        {icon}
      </ToolbarBtn>
      {open && (
        <div className={`editor-selection-menu editor-toolbar-popover${towardsStart ? ' editor-toolbar-popover--end' : ''}`}>
          {children(close)}
        </div>
      )}
    </div>
  );
}
