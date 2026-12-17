import { create } from 'zustand';

/**
 * The import window, opened by the title bar's Import or by files dragged
 * into the app window (`useImportDrop`), and mounted by `LeftSidebarRail`.
 * `dropped` hands the window the paths of a drop — the window that is open
 * already takes them as its next file. Each has a `seq` of its own, so the
 * same file dropped twice still counts twice.
 *
 * `backupOnly`: opened by the vault picker's "From backup" (and mounted there),
 * which needs no open vault — the window then takes only a vault's backup and
 * restores it as a new vault.
 */
interface ImportWindowStore {
  open: boolean;
  backupOnly: boolean;
  dropped: { seq: number; paths: string[] } | null;
  show: () => void;
  /** The vault picker's "From backup". */
  showBackup: () => void;
  /** Opens the window, if it is not open, with dragged-in files. */
  drop: (paths: string[]) => void;
  close: () => void;
}

let seq = 0;

export const useImportWindowStore = create<ImportWindowStore>((set) => ({
  open: false,
  backupOnly: false,
  dropped: null,
  show: () => set({ open: true, backupOnly: false }),
  showBackup: () => set({ open: true, backupOnly: true }),
  drop: (paths) => set((s) => ({ open: true, backupOnly: s.open && s.backupOnly, dropped: { seq: ++seq, paths } })),
  close: () => set({ open: false, backupOnly: false, dropped: null }),
}));
