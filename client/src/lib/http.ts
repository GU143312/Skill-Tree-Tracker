import { ApiError, buildAuthHeaders, fetchJson } from './api';

export type Http = <T>(
  path: string,
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  data?: unknown,
  signal?: AbortSignal,
) => Promise<T>;

export function httpClient(
  base: string,
  token: string,
  expired?: (message: string) => void,
): Http {
  return async <T>(
    path: string,
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE' = 'GET',
    data?: unknown,
    signal?: AbortSignal,
  ) => {
    try {
      return await fetchJson<T>(base + path, {
        method,
        signal,
        headers: buildAuthHeaders(
          token,
          data === undefined ? {} : { 'Content-Type': 'application/json' },
        ),
        ...(data === undefined ? {} : { body: JSON.stringify(data) }),
      });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401)
        expired?.('登录已过期 · Session expired');
      throw error;
    }
  };
}
export function failure(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}
