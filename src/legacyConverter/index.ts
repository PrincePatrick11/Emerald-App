/**
 * The converter's entry points for the rest of the app — the import window
 * loads them lazily; the vault list has its tiles (`ui/`).
 */
export { convertLegacyFile } from './convert';
export { cleanup } from './scratch';
export { LegacyNotice } from './notice';
