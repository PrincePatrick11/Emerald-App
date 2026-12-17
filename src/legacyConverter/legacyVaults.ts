import { unreadVaultRecords } from '../lib/vaultManager';

/**
 * A vault of Emerald 0.1.x as `vaults.json` still names it: a flat database
 * file (`dbName`) in the app's data folder, no folder of its own. The app
 * leaves such records out of its list and writes them back unchanged; this is
 * where they are read again.
 */
export interface LegacyVault {
  id: string;
  name: string;
  /** `emerald.db` or `emerald-{uuid}.db` — checked again by Rust before anything is read. */
  dbName: string;
  createdAt: string;
  /** Converted on this computer already — the tile says so; converting again stays possible. */
  converted: boolean;
}

/**
 * Which old vaults were converted, by their ID in `vaults.json`. Kept by the
 * app (local storage), not in the old record: the old data is never written.
 */
const CONVERTED_KEY = 'legacy-converted-vaults';

function convertedIds(): Set<string> {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(CONVERTED_KEY) ?? '[]');
    return new Set(Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : []);
  } catch {
    return new Set();
  }
}

/** Notes the old vault `id` as converted — or, with `converted` false, takes that back. */
export function markConverted(id: string, converted = true): void {
  const ids = convertedIds();
  if (converted) ids.add(id);
  else ids.delete(id);
  try {
    localStorage.setItem(CONVERTED_KEY, JSON.stringify([...ids]));
  } catch { /* the tile then just does not say so */ }
}

const DB_NAME_RE = /^emerald(-[0-9a-f-]{36})?\.db$/i;

export async function listLegacyVaults(): Promise<LegacyVault[]> {
  const records = await unreadVaultRecords();
  const vaults: LegacyVault[] = [];
  const converted = convertedIds();
  for (const raw of records) {
    if (typeof raw !== 'object' || raw === null) continue;
    const r = raw as Record<string, unknown>;
    if (typeof r.id !== 'string' || typeof r.dbName !== 'string' || !DB_NAME_RE.test(r.dbName)) continue;
    vaults.push({
      id: r.id,
      name: typeof r.name === 'string' && r.name.trim() ? r.name : 'Emerald',
      dbName: r.dbName,
      createdAt: typeof r.createdAt === 'string' ? r.createdAt : '',
      converted: converted.has(r.id),
    });
  }
  return vaults;
}
