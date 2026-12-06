import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CircleHelp } from 'lucide-react';
import { useOutsideClick } from '../../../hooks/useOutsideClick';

/**
 * The "?" beside a setting's or a section's name: its explanation, opened on a
 * click instead of standing under every row. Hovering shows the same text as a
 * tooltip. Escape and a click outside close it; Escape in the capture phase,
 * so the surrounding modal stays open.
 */
export default function HelpTip({ text, label }: {
  text: string;
  /** What it explains — the button's accessible name says "Explain …". */
  label: string;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const id = useId();
  useOutsideClick(open, () => setOpen(false), { refs: [ref], escape: 'capture' });

  return (
    <span ref={ref} className="relative inline-flex">
      <button
        type="button"
        className="settings-help-btn"
        aria-label={t('settings.help', { name: label })}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        // Open, the note says it already — no tooltip over it.
        title={open ? undefined : text}
        onClick={(e) => {
          // Inside a row that is a label, the click would toggle its switch too.
          e.preventDefault();
          setOpen((o) => !o);
        }}
      >
        <CircleHelp size={12} />
      </button>
      {open && (
        <span
          id={id}
          role="note"
          className="menu-surface absolute left-0 top-full mt-1 z-20 w-72 p-3 text-xs leading-[1.45] text-secondary normal-case tracking-normal font-normal"
        >
          {text}
        </span>
      )}
    </span>
  );
}
