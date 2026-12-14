export type FetchErrorCode = 'NETWORK' | 'TIMEOUT' | 'UNAUTHORIZED' | 'SERVER';

export interface FetchSuccess<T> {
  ok: true;
  data: T;
}

export interface FetchFailure {
  ok: false;
  code: FetchErrorCode;
  message: string;
  status?: number;
}

export type FetchResult<T> = FetchSuccess<T> | FetchFailure;

export function fetchOk<T>(data: T): FetchSuccess<T> {
  return { ok: true, data };
}

export function fetchErr(
  code: FetchErrorCode,
  message: string,
  status?: number
): FetchFailure {
  return status !== undefined ? { ok: false, code, message, status } : { ok: false, code, message };
}

export function classifyHttpStatus(status: number, fallbackMessage?: string): FetchFailure {
  if (status === 401 || status === 403) {
    return fetchErr(
      'UNAUTHORIZED',
      fallbackMessage || 'Sign in to access this content.',
      status
    );
  }
  if (status === 408 || status === 504) {
    return fetchErr(
      'TIMEOUT',
      fallbackMessage || 'The request timed out. Please try again.',
      status
    );
  }
  return fetchErr(
    'SERVER',
    fallbackMessage || `Server returned an unexpected error (${status}).`,
    status
  );
}

export function classifyFetchError(err: unknown, status?: number): FetchFailure {
  if (typeof status === 'number' && status >= 400) {
    return classifyHttpStatus(status);
  }

  if (err && typeof err === 'object') {
    const rec = err as Record<string, unknown>;
    if (rec.ok === false && typeof rec.code === 'string' && typeof rec.message === 'string') {
      const code = rec.code as FetchErrorCode;
      if (code === 'NETWORK' || code === 'TIMEOUT' || code === 'UNAUTHORIZED' || code === 'SERVER') {
        return fetchErr(code, rec.message, typeof rec.status === 'number' ? rec.status : undefined);
      }
    }
    if (typeof rec.status === 'number' && rec.status >= 400) {
      return classifyHttpStatus(
        rec.status,
        typeof rec.message === 'string' && rec.message.trim() ? rec.message.trim() : undefined
      );
    }
    const name = typeof rec.name === 'string' ? rec.name : '';
    const msg = typeof rec.message === 'string' ? rec.message : '';
    if (name === 'AbortError' || name === 'TimeoutError' || /timeout|timed out|aborted/i.test(msg)) {
      return fetchErr('TIMEOUT', 'The request timed out. Check your connection and try again.');
    }
    if (/401|403|unauthorized|forbidden|jwt|session expired/i.test(msg)) {
      return fetchErr('UNAUTHORIZED', 'Sign in to view this content.');
    }
    if (/5\d\d|http\s*5|internal server/i.test(msg)) {
      return fetchErr('SERVER', 'Our servers are temporarily unavailable. Please retry.');
    }
  }

  return fetchErr(
    'NETWORK',
    'Unable to reach Taffarus right now. Check your connection and try again.'
  );
}

export function safeReadStorageItem(
  read: () => string | null,
  onUnavailable?: (err: unknown) => void
): string | null {
  try {
    return read();
  } catch (err) {
    if (onUnavailable) onUnavailable(err);
    return null;
  }
}

export function safeParseJsonArray<T = unknown>(
  raw: string | null | undefined,
  onCorrupt?: (err: unknown) => void
): T[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch (err) {
    if (onCorrupt) onCorrupt(err);
    return [];
  }
}
