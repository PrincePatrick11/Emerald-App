/**
 * The vault that locks itself after a while without input ("Lock
 * automatically", Settings → Security, `security.autoLockMinutes`). What counts
 * is input in this window: a key, the mouse moved or pressed, the wheel, a
 * touch. Time keeps running while the window is in the background or the
 * computer sleeps; the first check after waking locks if the time is up.
 * `useAutoLock` arms it for an open encrypted vault; locking itself is the
 * "Lock" button's (`lockActive`), with the running edits saved first.
 */

/** Input that counts as someone at the app. */
export const ACTIVITY_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const;

/** How often the time without input is checked — a lock comes at most this late. */
export const IDLE_CHECK_MS = 10_000;

/** Whether `minutes` have passed since `lastActivity` (both in ms since the epoch). */
export function idleExpired(lastActivity: number, now: number, minutes: number): boolean {
  return now - lastActivity >= minutes * 60_000;
}

type ActivityTarget = Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;

/**
 * Calls `onIdle` once `minutes` pass on `target` without input, then stops
 * watching. Returns the function that stops it earlier.
 */
export function watchIdle(target: ActivityTarget, minutes: number, onIdle: () => void, now: () => number = Date.now): () => void {
  let lastActivity = now();
  // Whether the time is up — then it locks. Checked before input counts too:
  // a window in the background or a computer asleep checks rarely or not at
  // all, and the first input on return must not reset a clock that has run out.
  const expired = () => {
    if (!idleExpired(lastActivity, now(), minutes)) return false;
    stop();
    onIdle();
    return true;
  };
  const onActivity = () => {
    if (!expired()) lastActivity = now();
  };
  const options = { capture: true, passive: true };
  for (const type of ACTIVITY_EVENTS) target.addEventListener(type, onActivity, options);

  const stop = () => {
    clearInterval(timer);
    for (const type of ACTIVITY_EVENTS) target.removeEventListener(type, onActivity, options);
  };
  const timer = setInterval(expired, IDLE_CHECK_MS);
  return stop;
}

let held = 0;

/**
 * Runs `fn` without the vault locking itself meanwhile — long work nobody
 * types during (a password change, an import), which a lock in the middle
 * would undo or break. A lock due meanwhile waits for the next round.
 */
export async function withoutAutoLock<T>(fn: () => Promise<T>): Promise<T> {
  held += 1;
  try {
    return await fn();
  } finally {
    held -= 1;
  }
}

/**
 * Holds the lock until the returned function is called — for what stays on
 * screen rather than runs: a new recovery key not yet confirmed, which a lock
 * would take away unseen. Calling the release twice releases once.
 */
export function holdAutoLock(): () => void {
  held += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    held -= 1;
  };
}

/** Whether something runs that the lock must not interrupt (`withoutAutoLock`, `holdAutoLock`). */
export function autoLockHeld(): boolean {
  return held > 0;
}
