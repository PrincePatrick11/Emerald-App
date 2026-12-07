import { useTranslation } from 'react-i18next';
import { ChevronDown } from 'lucide-react';
import Dropdown from '../../ui/Dropdown';
import { VaultSign, vaultColorStyle } from '../../ui/VaultSign';
import type { Vault } from '../../../lib/vaultManager';

/**
 * The vault in the crumb above a cockpit page ("Cockpit · Vault ⌄"): a choice
 * of whose settings the page shows. Choosing one opens no vault — the page
 * stays and shows that vault's settings; what needs it open (security,
 * cleaning up) asks to unlock it, as for a locked one. A vault whose folder
 * cannot be reached cannot be chosen: its settings cannot be read.
 */
export default function CrumbVaultChoice({ vaults, current, unreachable, disabled, onChoose }: {
  vaults: readonly Vault[];
  current: Vault;
  unreachable: ReadonlyMap<string, 'missing' | 'denied'>;
  /** While the page must not be left (`pageBlocked`). */
  disabled: boolean;
  onChoose: (id: string) => void;
}) {
  const { t } = useTranslation();
  const options = vaults.map((v) => ({
    value: v.id,
    label: v.name,
    icon: (
      <span className="cockpit-crumb-sign" style={vaultColorStyle(v.color)}>
        <VaultSign symbol={v.symbol} size={14} />
      </span>
    ),
    disabled: unreachable.has(v.id),
    title: unreachable.has(v.id) ? t(unreachable.get(v.id) === 'denied' ? 'vault.accessDenied' : 'vault.missing') : undefined,
  }));
  return (
    <Dropdown
      value={current.id}
      options={options}
      onChange={(id) => { if (id !== current.id) onChoose(id); }}
      portal
      trigger={({ open, toggle }) => (
        <button
          type="button"
          className="cockpit-crumb-vault"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={t('start.chooseSettingsVault', { name: current.name })}
          disabled={disabled}
          onClick={toggle}
        >
          <span className="truncate">{current.name}</span>
          <ChevronDown size={12} className="shrink-0" />
        </button>
      )}
    />
  );
}
