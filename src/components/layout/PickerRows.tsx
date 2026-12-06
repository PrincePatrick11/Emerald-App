import { useRef, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle, Check, FolderOpen, Loader2, Pencil, Plus, RotateCcw, Trash2, X,
} from 'lucide-react';
import Button from '../ui/Button';
import BlockCheckbox from '../blocks/BlockCheckbox';
import InlineConfirm from '../ui/InlineConfirm';
import VaultSymbolPicker from '../ui/VaultSymbolPicker';
import { BADGE_SIGN_SIZE, VaultBadge, VaultBanner, VaultSign, vaultColorStyle } from '../ui/VaultSign';
import { newVaultTarget, splitPath, type Vault as VaultRecord } from '../../lib/vaultManager';
import type { VaultLook } from '../../lib/vaultSymbols';

/**
 * The tiles of the vault picker's grid, editing included, and the rows that
 * open across it (create, confirm).
 */

const INPUT_CLASS = 'input-field flex-1 min-w-0 rounded-md px-2.5 py-1.5 text-sm outline-none';

/**
 * Choose-folder button plus the folder the vault will actually land in.
 * Shared by the create row here, the add-vault backup import and the
 * cockpit's backup page — same choice, same display, same reset.
 */
export function VaultLocationRow({
  target, customPath, onPickFolder, onResetFolder,
}: {
  target: string | null;
  customPath: string | null;
  onPickFolder: () => void;
  onResetFolder: () => void;
}) {
  const { t } = useTranslation();
  const { parent: targetParent, leaf: targetLeaf } = splitPath(target ?? '');
  // The path appears in full length on a line of its own — `break-all`,
  // because a Windows path needs no spaces at which `break-words`
  // could wrap. Nothing is cut off: where the vault goes
  // has to be fully readable.
  return (
    <div className="space-y-1 min-w-0">
      <div className="flex items-center gap-2">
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

/** The badge doubles as the trigger of the sign-and-colour picker. */
function LookField({ look, name, onChange, anchorRef }: {
  look: VaultLook;
  name: string;
  onChange: (change: Partial<VaultLook>) => void;
  /** The tile or row it stands in — the picker opens below it, so the name stays in reach. */
  anchorRef: RefObject<HTMLElement | null>;
}) {
  const { t } = useTranslation();
  return (
    <VaultSymbolPicker
      symbol={look.symbol}
      color={look.color}
      name={name}
      onChange={onChange}
      anchorRef={anchorRef}
      trigger={({ toggle }) => (
        <button
          type="button"
          className="vault-badge vault-badge-interactive"
          style={vaultColorStyle(look.color)}
          title={t('vault.chooseSymbol')}
          aria-label={t('vault.chooseSymbol')}
          onClick={toggle}
        >
          <VaultSign symbol={look.symbol} size={BADGE_SIGN_SIZE} />
        </button>
      )}
    />
  );
}

function CommitButtons({ label, disabled, small, onCommit, onCancel }: {
  label: string;
  disabled: boolean;
  /** 24px, for the tile. */
  small?: boolean;
  onCommit: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const size = small ? 12 : 14;
  return (
    <div className="flex items-center gap-1 shrink-0">
      <Button tone="jade" compact small={small} title={label} aria-label={label} disabled={disabled} onClick={onCommit}>
        <Check size={size} />
      </Button>
      <Button tone="neutral" compact small={small} title={t('vault.cancel')} aria-label={t('vault.cancel')} onClick={onCancel}>
        <X size={size} />
      </Button>
    </div>
  );
}

/**
 * Name, sign and colour in one editor, committed together by the check
 * button. It stays a tile: the badge opens the sign-and-colour picker, the
 * field below takes the name.
 *
 * Deliberately no commit on blur: the picker's trigger and its cells take the
 * focus away from this input, so a blur commit would close the row mid-click
 * and take the picker with it.
 */
export function EditRow({
  name, look, onChangeName, onChangeLook, onCommit, onCancel,
}: {
  name: string;
  look: VaultLook;
  onChangeName: (name: string) => void;
  onChangeLook: (change: Partial<VaultLook>) => void;
  onCommit: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const tileRef = useRef<HTMLDivElement>(null);
  return (
    <div ref={tileRef} className="picker-tile picker-tile-editing" style={vaultColorStyle(look.color)}>
      <VaultBanner symbol={look.symbol} />
      <div className="picker-tile-layer flex items-center justify-between gap-2">
        <LookField look={look} name={name} onChange={onChangeLook} anchorRef={tileRef} />
        <CommitButtons small label={t('vault.save')} disabled={!name.trim()} onCommit={onCommit} onCancel={onCancel} />
      </div>
      <input
        autoFocus
        className="picker-tile-layer input-field w-full min-w-0 rounded-md px-2.5 py-1 text-sm outline-none"
        aria-label={t('vault.namePlaceholder')}
        value={name}
        onChange={(e) => onChangeName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onCommit();
          if (e.key === 'Escape') onCancel();
        }}
      />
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
        <LookField look={look} name={name} onChange={onChangeLook} anchorRef={rowRef} />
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

export function DeleteConfirmRow({
  vault, deleteFiles, busy, onToggleFiles, onConfirm, onCancel,
}: {
  vault: VaultRecord;
  deleteFiles: boolean;
  busy: boolean;
  onToggleFiles: (next: boolean) => void;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="picker-row picker-row-open flex-col items-stretch gap-2">
      <div className="flex items-center gap-3">
        <div className="picker-badge">{busy ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}</div>
        <div className="picker-row-name flex-1 min-w-0">{vault.name}</div>
        <InlineConfirm
          message={t(deleteFiles ? 'vault.deleteConfirmFiles' : 'vault.removeConfirm')}
          confirmLabel={t('vault.delete')}
          onConfirm={() => { if (!busy) onConfirm(); }}
          onCancel={onCancel}
        />
      </div>

      <div className="pl-12">
        <BlockCheckbox
          checked={deleteFiles}
          onChange={onToggleFiles}
          label={t('vault.deleteFiles')}
          hint={deleteFiles ? t('vault.deleteFilesWarning') : undefined}
          tone="danger"
        />
      </div>
    </div>
  );
}

/** A vault on this device, as a tile in its colour, its sign small in the
 *  badge and large as a faint banner behind. The open one is tinted and
 *  carries a check; choosing it goes back to it. Edit and delete show in its
 *  corner on hover or focus. */
export function VaultRow({
  vault, isActive, unreachable, isSwitching, busy, onSwitch, onEdit, onRelocate, onDelete,
}: {
  vault: VaultRecord;
  isActive: boolean;
  unreachable: 'missing' | 'denied' | null;
  isSwitching: boolean;
  busy: boolean;
  onSwitch: () => void;
  onEdit: () => void;
  onRelocate: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const isUnreachable = unreachable !== null;
  return (
    <div className={`picker-tile group${isActive ? ' picker-tile-active' : ''}`} style={vaultColorStyle(vault.color)}>
      <VaultBanner symbol={vault.symbol} />
      <button
        type="button"
        className="picker-tile-main"
        disabled={busy || (isUnreachable && !isActive)}
        onClick={onSwitch}
        title={isUnreachable ? undefined : isActive ? t('vault.backTo', { name: vault.name }) : vault.path}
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
      <span className="picker-tile-corner">
        <span className="picker-row-actions">
          {unreachable === 'missing' && (
            <Button tone="neutral" compact small title={t('vault.relocate')} aria-label={t('vault.relocate')} onClick={onRelocate}>
              <FolderOpen size={12} />
            </Button>
          )}
          <Button tone="neutral" compact small title={t('vault.edit')} aria-label={t('vault.edit')} onClick={onEdit}>
            <Pencil size={12} />
          </Button>
          <Button tone="danger" compact small title={t('vault.delete')} aria-label={t('vault.delete')} onClick={onDelete}>
            <Trash2 size={12} />
          </Button>
        </span>
      </span>
    </div>
  );
}

/** The last tile: a new vault. */
export function CreateTile({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation();
  return (
    <button type="button" className="picker-tile-new" onClick={onClick}>
      <Plus size={16} />
      {t('vault.add')}
    </button>
  );
}
