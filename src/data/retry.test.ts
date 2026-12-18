import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { retryUntil } from './retry';

describe('retryUntil', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('tries again after the growing waits until it works', async () => {
    let calls = 0;
    const attempt = vi.fn(async () => {
      calls += 1;
      if (calls < 3) throw new Error('Failed to fetch');
      return 'in';
    });
    const onError = vi.fn();
    const result = retryUntil(attempt, () => false, onError);

    await vi.advanceTimersByTimeAsync(0);
    expect(attempt).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(attempt).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1_999);
    expect(attempt).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    await expect(result).resolves.toBe('in');
    expect(onError).toHaveBeenCalledTimes(2);
  });

  it('tries at once when the connection comes back, and not again on the timer', async () => {
    const attempt = vi.fn().mockRejectedValueOnce(new Error('Failed to fetch')).mockResolvedValue('in');
    const result = retryUntil(attempt, () => false);
    await vi.advanceTimersByTimeAsync(0);

    window.dispatchEvent(new Event('online'));
    await expect(result).resolves.toBe('in');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(attempt).toHaveBeenCalledTimes(2);
  });

  it('stops quietly once told to', async () => {
    let stopped = false;
    const attempt = vi.fn(async () => {
      throw new Error('Failed to fetch');
    });
    void retryUntil(attempt, () => stopped);
    await vi.advanceTimersByTimeAsync(0);

    stopped = true;
    await vi.advanceTimersByTimeAsync(60_000);
    window.dispatchEvent(new Event('online'));
    expect(attempt).toHaveBeenCalledTimes(1);
  });
});
