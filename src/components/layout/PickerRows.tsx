import { useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle, ArchiveRestore, Check, FolderOpen, ListX, Loader2, Lock, Pencil, Plus, RotateCcw, X,
} from '../../lib/emeraldIconSet';
import Button from '../ui/Button';
import VaultLookField from '../ui/VaultLookField';
import { VaultBadge, VaultBanner, useVaultColorStyle } from '../ui/VaultSign';
import { newVaultTarget, splitPath, type Vault as VaultRecord } from '../../lib/vaultManager';
import type { VaultLook } from '../../lib/vaultSymbols';

/**
 * The tiles of the vault picker's grid and the row that opens across it to
 * create one.
 */

const INPUT_CLASS = 'input-field flex-1 min-w-0 rounded-md px-2.5 py-1.5 text-sm outline-none';

/**
 * Choose-folder button plus the folder the vault will actually land in.
 * Shared by the create row here, the add-vault backup import and the
 * backup plan in Settings — same choice, same display, same reset.
 *
 * `inline`: the folder as a value on one line before the buttons, for a
 * settings row; when space runs short its parent path is shortened and the
 * folder's own name stays (the full path in
 * the tooltip). Otherwise it stands in full on a line of its own.
 */
export function VaultLocationRow({
  target, customPath, onPickFolder, onResetFolder, inline = false,
}: {
  target: string | null;
  customPath: string | null;
  onPickFolder: () => void;
  onResetFolder: () => void;
  inline?: boolean;
}) {
  const { t } = useTranslation();
  const { parent: targetParent, leaf: targetLeaf } = splitPath(target ?? '');
  const buttons = (
    <div className="flex items-center gap-2 shrink-0">
      <Button variant="secondary" className="shrink-0" onClick={onPickFolder}>
        <FolderOpen size={14} />
        {t('vault.chooseFolder')}
      </Button>
      {customPath && (
        <Button variant="ghost" className="shrink-0" title={t('vault.defaultFolder')} aria-label={t('vault.defaultFolder')} onClick={onResetFolder}>
          <RotateCcw size={14} />
        </Button>
      )}
    </div>
  );
  if (inline) {
    return (
      <div className="flex items-center gap-3 min-w-0">
        <span className="flex min-w-0 max-w-[18rem] text-xs" title={target ?? undefined}>
          <span className="text-subtle truncate">{targetParent}</span>
          <span className="text-muted shrink-0 max-w-full truncate">{targetLeaf}</span>
        </span>
        {buttons}
      </div>
    );
  }
  // The path appears in full length on a line of its own — `break-all`,
  // because a Windows path needs no spaces at which `break-words`
  // could wrap. Nothing is cut off: where the vault goes
  // has to be fully readable.
  return (
    <div className="space-y-1 min-w-0">
      {buttons}
      <span className="block text-xs break-all">
        <span className="text-subtle">{targetParent}</span>
        <span className="text-muted">{targetLeaf}</span>
      </span>
    </div>
  );
}

/** The line under a tile's name: a fixed "only here" with its dot — the place a
 *  vault's sync state will take once sync comes back — and "open" on the open one. */
function StateLine({ isActive }: { isActive: boolean }) {
  const { t } = useTranslation();
  return (
    <span className="picker-tile-state">
      <span className="picker-tile-dot" aria-hidden />
      <span className="truncate">
        {t('vault.stateLocal')}
        {isActive && ` · ${t('start.opened')}`}
      </span>
    </span>
  );
}

function CommitButtons({ label, disabled, onCommit, onCancel }: {
  label: string;
  disabled: boolean;
  onCommit: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-1 shrink-0">
      <Button tone="jade" compact title={label} aria-label={label} disabled={disabled} onClick={onCommit}>
        <Check size={14} />
      </Button>
      <Button tone="neutral" compact title={t('vault.cancel')} aria-label={t('vault.cancel')} onClick={onCancel}>
        <X size={14} />
      </Button>
    </div>
  );
}

export function CreateRow({
  name, look, baseDir, customPath, onChangeName, onChangeLook, onPickFolder, onResetFolder,
  onCommit, onCancel,
}: {
  name: string;
  look: VaultLook;
  baseDir: string | null;
  customPath: string | null;
  onChangeName: (name: string) => void;
  onChangeLook: (change: Partial<VaultLook>) => void;
  onPickFolder: () => void;
  onResetFolder: () => void;
  onCommit: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  // The row shows the folder the vault actually ends up in — not
  // merely the prompt to choose one.
  const target = newVaultTarget(baseDir, customPath, name);
  const rowRef = useRef<HTMLDivElement>(null);
  return (
    <div className="picker-row picker-row-open flex-col items-stretch gap-2">
      <div ref={rowRef} className="flex items-center gap-3">
        <VaultLookField look={look} name={name} onChange={onChangeLook} anchorRef={rowRef} />
        <input
          autoFocus
          className={INPUT_CLASS}
          placeholder={t('vault.namePlaceholder')}
          value={name}
          onChange={(e) => onChangeName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') onCommit();
            if (e.key === 'Escape') onCancel();
          }}
        />
        <CommitButtons label={t('vault.create')} disabled={!name.trim()} onCommit={onCommit} onCancel={onCancel} />
      </div>
      <div className="pl-12">
        <VaultLocationRow target={target} customPath={customPath} onPickFolder={onPickFolder} onResetFolder={onResetFolder} />
      </div>
    </div>
  );
}

/** A vault on this device, as a tile in its colour, its sign small in the
 *  badge and large as a faint banner behind. A click opens it; the open one
 *  is tinted and carries a check. In its corner, on hover or focus, small
 *  buttons on a quiet plate of their own, so the banner does not run through
 *  them: lock (the open vault, when it has a password) and the pencil to its
 *  name, sign and colour — and, while its folder is out of reach, the way to
 *  find it again (when missing) and to take it off the list. */
export function VaultRow({
  vault, isActive, canRetry = false, unreachable, isSwitching, busy, canLock, onSwitch, onEdit, onLock, onRelocate, onRemove,
}: {
  vault: VaultRecord;
  isActive: boolean;
  /** The vault to start with, which could not be opened: its card tries again. */
  canRetry?: boolean;
  unreachable: 'missing' | 'denied' | null;
  isSwitching: boolean;
  busy: boolean;
  canLock: boolean;
  onSwitch: () => void;
  onEdit: () => void;
  onLock: () => void;
  onRelocate: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const isUnreachable = unreachable !== null;
  const colorStyle = useVaultColorStyle(vault.color);
  return (
    <div className={`picker-tile group${isActive ? ' picker-tile-active' : ''}`} style={colorStyle}>
      <VaultBanner symbol={vault.symbol} />
      <button
        type="button"
        className="picker-tile-main"
        disabled={busy || (isUnreachable && !isActive && !canRetry)}
        onClick={onSwitch}
        title={isUnreachable ? undefined : vault.path}
      >
        {/* Status beats identity: during a switch and with an unreachable
            folder, what is going on matters, not which vault it is. */}
        <VaultBadge symbol={vault.symbol}>
          {isSwitching
            ? <Loader2 size={18} className="animate-spin" />
            : isUnreachable
              ? <AlertTriangle size={18} className="text-danger" />
              : undefined}
        </VaultBadge>
        <span className="block min-w-0">
          <span className="picker-row-name">{vault.name}</span>
          {unreachable ? (
            <span className="picker-tile-state text-danger">
              <span className="truncate">{t(unreachable === 'denied' ? 'vault.accessDenied' : 'vault.missing')}</span>
            </span>
          ) : (
            <StateLine isActive={isActive} />
          )}
        </span>
      </button>

      {isActive && (
        <span className="picker-tile-check" aria-hidden>
          <Check size={12} strokeWidth={3} />
        </span>
      )}
      <span className="picker-tile-actions">
        {unreachable === 'missing' && (
          <TileAction label={t('vault.relocate')} onClick={onRelocate}><FolderOpen size={12} /></TileAction>
        )}
        {canLock && (
          <TileAction label={t('security.lockTooltip')} disabled={busy} onClick={onLock}><Lock size={12} /></TileAction>
        )}
        {isUnreachable && (
          <TileAction label={t('vault.removeFromList', { name: vault.name })} disabled={busy} onClick={onRemove}><ListX size={12} /></TileAction>
        )}
        <TileAction label={t('vault.settingsOf', { name: vault.name })} onClick={onEdit}><Pencil size={12} /></TileAction>
      </span>
    </div>
  );
}

/** One of a tile's corner buttons: the quiet icon button, 24px with its 12px icon. */
function TileAction({ label, disabled, onClick, children }: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    // `flex`: the ghost button is padding only — this centres its icon.
    <Button variant="ghost" className="flex" title={label} aria-label={label} disabled={disabled} onClick={onClick}>
      {children}
    </Button>
  );
}

/**
 * The dashed card at the end of the vaults: "＋ Open vault", and under it its
 * three ways — create a new one, add one that already exists on disk (picked
 * by its emerald.db), or restore a backup as a new one (the import window,
 * no vault open needed). Greyed out while a vault is being switched.
 */
export function OpenVaultTile({ onCreate, onOpenExisting, onFromBackup, disabled }: {
  onCreate: () => void;
  onOpenExisting: () => void;
  onFromBackup: () => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div className={`picker-tile-new${disabled ? ' picker-tile-new-disabled' : ''}`}>
      <span className="picker-tile-new-title">
        <Plus size={16} />
        {t('vault.open')}
      </span>
      <span className="picker-tile-new-ways">
        <button type="button" className="start-foot-action" disabled={disabled} onClick={onCreate}>
          <Plus size={12} />
          {t('vault.createNew')}
        </button>
        <button type="button" className="start-foot-action" disabled={disabled} onClick={onOpenExisting}>
          <FolderOpen size={12} />
          {t('vault.chooseExisting')}
        </button>
        <button type="button" className="start-foot-action" disabled={disabled} onClick={onFromBackup}>
          <ArchiveRestore size={12} />
          {t('vault.fromBackup')}
        </button>
      </span>
    </div>
  );
}
