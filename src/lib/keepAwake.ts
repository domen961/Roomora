import { useEffect } from "react";

/**
 * Keeps the phone's screen on while `active`: a locked phone pauses the page and drops its
 * connections. The browser may refuse (battery saver, old browsers); then nothing changes.
 * Turn it on right after a tap: Safari only allows it then.
 */
export function useKeepAwake(active: boolean) {
  useEffect(() => {
    if (!active || !navigator.wakeLock) return;
    let over = false, asking = false;
    let lock: WakeLockSentinel | null = null;

    const ask = async () => {
      if (over || asking || document.hidden || (lock && !lock.released)) return;
      asking = true;
      try {
        lock = await navigator.wakeLock.request("screen");
        if (over) lock.release().catch(() => {});
      } catch {
        // Refused. The next tap or return to the page asks again.
      } finally {
        asking = false;
      }
    };

    ask();
    // The browser drops the lock whenever the page is hidden, so ask again afterwards.
    document.addEventListener("visibilitychange", ask);
    document.addEventListener("pointerup", ask);
    return () => {
      over = true;
      document.removeEventListener("visibilitychange", ask);
      document.removeEventListener("pointerup", ask);
      lock?.release().catch(() => {});
    };
  }, [active]);
}
