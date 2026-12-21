// Base comune delle chiamate REST. Il percorso è relativo: lo inoltra Vite in sviluppo, nginx in Docker.

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`Il server ha risposto ${status}`);
    this.status = status;
  }
}

interface Options {
  method?: 'GET' | 'POST';
  body?: unknown;
  token?: string;
}

export async function request<T>(path: string, { method = 'GET', body, token }: Options = {}): Promise<T> {
  const response = await fetch(`/api/${path}`, {
    method,
    headers: {
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw new ApiError(response.status);
  return (await response.json()) as T;
}
