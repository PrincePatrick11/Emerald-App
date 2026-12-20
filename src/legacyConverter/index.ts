/**
 * The converter's entry points for the rest of the app — the import window
 * loads them lazily; the vault list has its tiles (`ui/`).
 */
export { convertLegacyFile, releaseConverted } from './convert';
export { LegacyNotice } from './notice';
