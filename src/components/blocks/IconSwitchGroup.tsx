import type { LucideIcon } from 'lucide-react';
import TabIconButton from '../ui/TabIconButton';

interface SwitchBase {
  key: string;
  /** Tooltip and accessible name: what it is and what it does. */
  title: string;
  on: boolean;
  disabled?: boolean;
}

/** A switch shows an icon, or a short word (`text`) where the icon alone would say too little. */
export type IconSwitch = SwitchBase & ({ icon: LucideIcon; text?: never } | { text: string; icon?: never });

/**
 * Small switches side by side in a shared frame, each on or off by itself —
 * an icon, or a short word (`text`) — with its tooltip: the look of a field's
 * uses in the builder (`FieldUseToggles`) and of a block's icon settings under its row in the
 * properties' block list (`BlockSettingsRow`), so both read the same.
 */
export default function IconSwitchGroup({ label, switches, onToggle }: {
  label: string;
  switches: readonly IconSwitch[];
  onToggle: (key: string, on: boolean) => void;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex flex-shrink-0 gap-px p-0.5 rounded-md border border-edge bg-well-strong">
      {switches.map(({ key, icon: Icon, text, title, on, disabled }) => (
        <TabIconButton
          key={key}
          compact
          active={on}
          aria-pressed={on}
          disabled={disabled}
          title={title}
          aria-label={title}
          onClick={() => onToggle(key, !on)}
          className={text ? 'px-2 text-xs leading-[14px] whitespace-nowrap' : undefined}
        >
          {Icon ? <Icon size={14} /> : text}
        </TabIconButton>
      ))}
    </div>
  );
}
