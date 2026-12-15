import type { LucideIcon } from 'lucide-react';
import TabIconButton from '../ui/TabIconButton';

export interface IconSwitch {
  key: string;
  icon: LucideIcon;
  /** Tooltip and accessible name: what it is and what it does. */
  title: string;
  on: boolean;
  disabled?: boolean;
}

/**
 * Small icon switches side by side in a shared frame, each on or off by
 * itself, with its tooltip — the look of a field's uses in the builder
 * (`FieldUseToggles`) and of a block's icon settings in its bar
 * (`BlockSettingsBar`), so both read the same.
 */
export default function IconSwitchGroup({ label, switches, onToggle }: {
  label: string;
  switches: readonly IconSwitch[];
  onToggle: (key: string, on: boolean) => void;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex flex-shrink-0 gap-px p-0.5 rounded-md border border-edge bg-well-strong">
      {switches.map(({ key, icon: Icon, title, on, disabled }) => (
        <TabIconButton
          key={key}
          compact
          active={on}
          aria-pressed={on}
          disabled={disabled}
          title={title}
          aria-label={title}
          onClick={() => onToggle(key, !on)}
        >
          <Icon size={14} />
        </TabIconButton>
      ))}
    </div>
  );
}
