import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { CircleHelp } from '../../../lib/emeraldIconSet';
import AnchoredPopover from '../../ui/AnchoredPopover';

/** An open "?" note wherever it hangs — for a popover holding a `HelpTip`, which counts it as inside (`useOutsideClick`'s `inside`). */
export const HELP_NOTE_SELECTOR = '.settings-help-note';

/**
 * The "?" beside a setting's or a section's name: its explanation, opened on a
 * click instead of standing under every row. Hovering shows the same text as a
 * tooltip. The note is an `AnchoredPopover`: out of the settings page's scrolling
 * page, so the last row's note is not cut off, flipped above where there is no
 * room below. Escape and a click outside close it; Escape in the capture
 * phase, so the settings page around it stays open.
 */
export default function HelpTip({ text, label }: {
  text: string;
  /** What it explains — the button's accessible name says "Explain …". */
  label: string;
}) {
  const { t } = useTranslation();
  const id = useId();

  return (
    <AnchoredPopover
      wrapperClassName="relative inline-flex"
      className="settings-help-note w-72 p-3 text-xs leading-[1.45] text-secondary normal-case tracking-normal font-normal"
      trigger={({ open, toggle }) => (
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
            toggle();
          }}
        >
          <CircleHelp size={12} />
        </button>
      )}
    >
      {() => <div id={id} role="note">{text}</div>}
    </AnchoredPopover>
  );
}
