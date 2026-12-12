import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WakingUp } from '../src/components/Root.jsx';
import { apiRequest } from '../src/lib/api.js';
import { SLOW_AFTER_MS, watchRequest } from '../src/lib/wakeUp.js';

/** A request that answers only when told to. */
function later() {
  let finish;
  let fail;
  const promise = new Promise((resolve, reject) => {
    finish = resolve;
    fail = reject;
  });
  return { promise, finish, fail };
}

const notice = () => screen.queryByText('The server is waking up.');

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the waking-up notice', () => {
  it('shows only after a request has waited a while, and goes away when it is answered', async () => {
    render(<WakingUp />);
    const request = later();
    watchRequest(request.promise);

    await act(() => vi.advanceTimersByTimeAsync(SLOW_AFTER_MS - 1));
    expect(notice()).toBeNull();

    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(notice()).not.toBeNull();
    expect(screen.getByRole('status').textContent).toContain('up to a minute');

    await act(async () => request.finish('answer'));
    expect(notice()).toBeNull();
  });

  it('stays until every slow request is answered, failed ones included', async () => {
    render(<WakingUp />);
    const first = later();
    const second = later();
    watchRequest(first.promise);
    watchRequest(second.promise).catch(() => {});
    await act(() => vi.advanceTimersByTimeAsync(SLOW_AFTER_MS));

    await act(async () => first.finish('answer'));
    expect(notice()).not.toBeNull();

    await act(async () => second.fail(new Error('Network down')));
    expect(notice()).toBeNull();
  });

  it('never shows for a quick answer', async () => {
    render(<WakingUp />);
    const request = later();
    watchRequest(request.promise);
    await act(async () => request.finish('answer'));

    await act(() => vi.advanceTimersByTimeAsync(SLOW_AFTER_MS * 2));
    expect(notice()).toBeNull();
  });

  it('is left to the offline notice when there is no internet', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    render(<WakingUp />);
    const request = later();
    watchRequest(request.promise);
    await act(() => vi.advanceTimersByTimeAsync(SLOW_AFTER_MS));
    expect(notice()).toBeNull();
    await act(async () => request.finish('answer'));
  });

  it('watches every call to the API', async () => {
    const response = later();
    vi.stubGlobal(
      'fetch',
      vi.fn(() => response.promise),
    );
    render(<WakingUp />);
    const call = apiRequest('/programs');

    await act(() => vi.advanceTimersByTimeAsync(SLOW_AFTER_MS));
    expect(notice()).not.toBeNull();

    await act(async () => response.finish(new Response(JSON.stringify({ data: [] }), { status: 200 })));
    await expect(call).resolves.toEqual({ data: [] });
    expect(notice()).toBeNull();
  });
});
