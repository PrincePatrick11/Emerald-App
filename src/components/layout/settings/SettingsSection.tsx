import { useId, type ReactNode } from 'react';
import { AlertTriangle, Check, CloudOff, type LucideIcon } from '../../../lib/emeraldIconSet';
import { Switch } from '../../ui/Switch';
import HelpTip from './HelpTip';

/**
 * A card on the settings page (Z9): a small uppercase title — with a "?"
 * (`HelpTip`) for what the card is about, not a sentence under it — and below
 * it rows (`SettingsRow`, `SettingRow`) parted by fine lines, or free content
 * in `SettingsCardBody`. Without a title the rows start at the top.
 */
export default function SettingsSection({
  title,
  description,
  aside,
  tone,
  children,
}: {
  title?: string;
  description?: string;
  /** At the right of the title. */
  aside?: ReactNode;
  /** `danger`: a red-edged card for what cannot be undone, at the foot of a page (the danger zone). */
  tone?: 'danger';
  children: ReactNode;
}) {
  return (
    <section className={`settings-card${tone === 'danger' ? ' settings-card-danger' : ''}`}>
      {title && (
        <div className="settings-card-title">
          {title}
          {description && <HelpTip text={description} label={title} />}
          {aside && <span className="ml-auto">{aside}</span>}
        </div>
      )}
      {children}
    </section>
  );
}

/** Content of a card that is not a row: fields, a recovery key, a status. */
export function SettingsCardBody({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`settings-card-body${className ? ` ${className}` : ''}`}>{children}</div>;
}

/**
 * One row of a card: icon, name and "?" on the left, the control on the
 * right — or, when it does not fit beside them, under them over the full
 * width. `SettingRow` draws a catalog setting with it; a section's own
 * content (security, cleaning up, backup) draws its rows with it too.
 */
export function SettingsRow({ icon: Icon, label, help, htmlFor, wide, setting, children }: {
  icon?: LucideIcon;
  label: ReactNode;
  /** The explanation behind the "?". */
  help?: string;
  /** A click on the name acts on this control (a switch toggles). */
  htmlFor?: string;
  /** The control takes the full width under the name. */
  wide?: boolean;
  /** A catalog setting's key, as `data-setting` for selectors that outlive a session. */
  setting?: string;
  children?: ReactNode;
}) {
  const text = typeof label === 'string' ? label : '';
  return (
    <div className="settings-setting-row" data-setting={setting}>
      <span className="settings-row-name">
        {Icon && <Icon size={16} className="shrink-0" />}
        {htmlFor
          ? <label htmlFor={htmlFor} className="cursor-pointer min-w-0">{label}</label>
          : <span className="min-w-0">{label}</span>}
        {help && <HelpTip text={help} label={text} />}
      </span>
      {children && <div className={wide ? 'w-full' : 'settings-row-control'}>{children}</div>}
    </div>
  );
}

/**
 * A row whose control is a `Switch`: a click on the name toggles it, `help`
 * stands behind the "?". A block's settings field draws every on/off setting
 * with it.
 */
export function SettingsSwitchRow({ icon, label, help, checked, disabled, onChange }: {
  icon?: LucideIcon;
  label: string;
  help?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  const id = useId();
  return (
    <SettingsRow icon={icon} label={label} help={help} htmlFor={id}>
      <Switch id={id} checked={checked} disabled={disabled} onChange={onChange} />
    </SettingsRow>
  );
}

/**
 * The feedback for an action: a symbol and a sentence, the one way to show it.
 *
 * `success` green, `error` red, `muted` quiet: an outcome that is not a defect
 * (nobody answered, there is nothing to do). Each tone brings its own
 * symbol; `icon` overrides it where an error corresponds to a calm situation.
 */
export function SettingsStatus({ tone, icon, children, className }: {
  tone: 'success' | 'error' | 'muted';
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <p className={`text-xs flex items-start gap-1.5 ${STATUS_TONE_CLASS[tone]}${className ? ` ${className}` : ''}`}>
      <span className="shrink-0 mt-0.5">{icon ?? STATUS_ICON[tone]}</span>
      <span className="min-w-0 break-words">{children}</span>
    </p>
  );
}

const STATUS_TONE_CLASS = {
  success: 'text-accent',
  error: 'text-danger',
  muted: 'text-muted',
} as const;

const STATUS_ICON = {
  success: <Check size={12} />,
  error: <AlertTriangle size={12} />,
  muted: <CloudOff size={12} />,
} as const;

/**
 * A packing list: the heading and below it checkboxes in two columns — what
 * comes along, not which setting applies. The caller brings the checkboxes.
 */
export function SettingsCheckboxGrid({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="label-xs mb-2">{label}</p>
      <div className="grid grid-cols-2 gap-x-4 gap-y-2">{children}</div>
    </div>
  );
}

/** The explanatory sentence under a setting — under a section or a row within it. */
export function SettingsDescription({ children, className = 'mb-2' }: { children: ReactNode; className?: string }) {
  return (
    <p className={`text-xs text-muted ${className}`}>
      {children}
    </p>
  );
}
