import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TOAST_MS, Toast } from './Toast';
import type { ToastNotice } from './Toast';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  vi.useFakeTimers();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

const show = (notice: ToastNotice | null, onGone: () => void): void => {
  act(() => root.render(<Toast notice={notice} onGone={onGone} />));
};

describe('Toast', () => {
  it('shows a notice in a polite live region and asks for it to go after TOAST_MS', () => {
    const onGone = vi.fn();
    show({ id: 1, text: 'Not saved' }, onGone);
    expect(host.querySelector('[role="status"]')?.textContent).toBe('Not saved');

    act(() => vi.advanceTimersByTime(TOAST_MS - 1));
    expect(onGone).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(onGone).toHaveBeenCalledTimes(1);
  });

  it('starts its time again for a new notice with the same text', () => {
    const onGone = vi.fn();
    show({ id: 1, text: 'Not saved' }, onGone);
    act(() => vi.advanceTimersByTime(TOAST_MS - 1_000));
    show({ id: 2, text: 'Not saved' }, onGone);
    act(() => vi.advanceTimersByTime(TOAST_MS - 1));
    expect(onGone).not.toHaveBeenCalled();
  });

  it('keeps the empty live region when there is nothing to say', () => {
    show(null, vi.fn());
    expect(host.querySelector('[role="status"]')?.textContent).toBe('');
  });
});
