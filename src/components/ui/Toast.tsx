import { useEffect } from 'react';
import s from './Toast.module.css';

/** How long a notice stays. */
export const TOAST_MS = 4_000;

/** One notice. A new id restarts the time, even with the same text. */
export interface ToastNotice {
  id: number;
  text: string;
}

/**
 * A short message at the foot of the screen that goes by itself. One at a
 * time: the owner replaces `notice`, and is asked to clear it (`onGone`) after
 * `duration`. The live region stays in the page, so screen readers announce
 * each notice as it arrives. Sits above the tab bar where the page sets
 * `--toast-bottom` (../../app/Shell.module.css).
 */
export function Toast({ notice, onGone, duration = TOAST_MS }: { notice: ToastNotice | null; onGone: () => void; duration?: number }): JSX.Element {
  useEffect(() => {
    if (notice === null) return;
    const timer = setTimeout(onGone, duration);
    return () => clearTimeout(timer);
  }, [notice, onGone, duration]);

  return (
    <div className={s.layer} role="status" aria-live="polite">
      {notice !== null && <p className={s.toast}>{notice.text}</p>}
    </div>
  );
}
