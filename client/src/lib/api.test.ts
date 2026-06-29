import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildAuthHeaders, fetchJson, readErrorMessage } from './api';

describe('api helpers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('buildAuthHeaders merges existing headers with bearer token', () => {
    const headers = buildAuthHeaders('token-123', {
      'Content-Type': 'application/json',
    }) as Record<string, string>;

    expect(headers['Content-Type']).toBe('application/json');
    expect(headers.Authorization).toBe('Bearer token-123');
  });

  it('readErrorMessage reads array-based validation messages', async () => {
    const response = new Response(
      JSON.stringify({ message: ['field a invalid', 'field b missing'] }),
      {
        status: 400,
        statusText: 'Bad Request',
        headers: { 'Content-Type': 'application/json' },
      },
    );

    await expect(readErrorMessage(response)).resolves.toBe(
      'field a invalid | field b missing',
    );
  });

  it('fetchJson returns parsed payload on successful response', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await expect(fetchJson<{ ok: boolean }>('/mock')).resolves.toEqual({
      ok: true,
    });
  });

  it('fetchJson throws ApiError with backend message on non-2xx response', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Unauthorized' }), {
        status: 401,
        statusText: 'Unauthorized',
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await expect(fetchJson('/mock')).rejects.toEqual(
      expect.objectContaining({
        status: 401,
        message: 'Unauthorized',
      }),
    );
  });
});
