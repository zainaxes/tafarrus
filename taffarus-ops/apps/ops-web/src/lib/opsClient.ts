export const API_BASE = (import.meta.env.VITE_OPS_API_URL ?? "").replace(
  /\/+$/,
  ""
);

export interface OpsActor {
  id: string;
  email: string;
  role: string;
}

export class OpsApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function opsRequest<T>(
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });

  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) {
    throw new OpsApiError(
      res.status,
      data.error ?? `Request failed (${res.status})`
    );
  }
  return data as T;
}
