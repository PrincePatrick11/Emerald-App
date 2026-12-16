/**
 * Values a block delivers (`BlockValue`), read the same way wherever the app
 * shows or orders them (the order of views: `compareFieldData` in
 * `valueConditions.ts`) — pure, so the checks run it under Node.
 */

/** The live title of a link target, `undefined` if it is gone (trash, deleted for good). */
export type LinkTitleOf = (link: { id: string; targetKind: string }) => string | undefined;

/**
 * What a link value shows: the target's current title, looked up by its ID as
 * link chips do — the name stored with the link only where the target is gone
 * (or no lookup is at hand).
 */
export function linkValueTitle(value: { id: string; targetKind: string; label: string }, titleOf?: LinkTitleOf): string {
  return titleOf?.(value) ?? value.label;
}
