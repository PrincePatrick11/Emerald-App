/**
 * Names typed into an add field (`AddField`) and not yet confirmed with Enter,
 * and a view page's name or section title still waiting for its pause (`useSavedText`).
 * Before every open page goes at once — whatever goes through
 * `resolveOpenEdits` or `saveOpenEdits`, which list those moments — each
 * field still holding text adds it as Enter would; an empty one adds nothing. Without this the text went
 * with the field, and an add field that adds on blur would try it only once
 * the database was already closed.
 */

/** Adds what the field holds, clears it; resolves once the thing is written. */
type Flush = () => Promise<unknown> | void;

const fields = new Set<Flush>();

/** A mounted add field; the returned function takes it off again. */
export function registerPendingAdd(flush: Flush): () => void {
  fields.add(flush);
  return () => { fields.delete(flush); };
}

/**
 * Adds what every field still holds and waits until it is written. Owners log
 * their own failures; the log here is a safety net for one that slipped
 * through, and the others go ahead regardless.
 */
export async function flushPendingAdds(): Promise<void> {
  const results = await Promise.allSettled([...fields].map((flush) => flush()));
  for (const result of results) {
    if (result.status === 'rejected') console.error('[pendingAdds] adding a typed name failed', result.reason);
  }
}
