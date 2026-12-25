import { apiErrorSchema } from '@sehne/shared';

export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

type Options = { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown; headers?: Record<string, string> };

const call = (path: string, { method = 'GET', body, headers }: Options) =>
  fetch(`/api/v1${path}`, {
    method,
    cache: 'no-store',
    signal: AbortSignal.timeout(body instanceof FormData ? 120_000 : 15_000),
    ...(body instanceof FormData ? { body, headers } : body !== undefined ? { headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) } : { headers }),
  });

let refreshing: Promise<boolean> | null = null;
/** Eyni anda bir neçə sorğu 401 alsa, giriş yalnız bir dəfə yenilənir. */
function refresh() {
  refreshing ??= call('/auth/refresh', { method: 'POST' })
    .then((response) => response.ok, () => false)
    .finally(() => { refreshing = null; });
  return refreshing;
}

export async function api<T = void>(path: string, options: Options = {}): Promise<T> {
  let response: Response;
  try {
    response = await call(path, options);
    if (response.status === 401 && path !== '/auth/login' && (await refresh())) response = await call(path, options);
  } catch {
    throw new ApiFailure(0, 'NETWORK', 'Serverə qoşulmaq olmadı. İnterneti yoxla və yenidən cəhd et');
  }
  if (response.ok) return (response.status === 204 ? undefined : await response.json()) as T;
  const parsed = apiErrorSchema.safeParse(await response.json().catch(() => null));
  if (parsed.success) throw new ApiFailure(response.status, parsed.data.code, parsed.data.message, parsed.data.fields);
  throw new ApiFailure(response.status, 'UNKNOWN', 'Serverdə xəta baş verdi, bir az sonra yenidən yoxla');
}

/** Fayl kimi yükləyir. Adi link giriş müddəti bitəndə xəta səhifəsi açardı. */
export async function download(path: string, name: string) {
  const send = () => fetch(`/api/v1${path}`, { cache: 'no-store', signal: AbortSignal.timeout(60_000) });
  let response: Response;
  try {
    response = await send();
    if (response.status === 401 && (await refresh())) response = await send();
  } catch {
    throw new ApiFailure(0, 'NETWORK', 'Serverə qoşulmaq olmadı. İnterneti yoxla və yenidən cəhd et');
  }
  if (!response.ok) throw new ApiFailure(response.status, 'UNKNOWN', 'Fayl hazırlanmadı, bir az sonra yenidən yoxla');
  const url = URL.createObjectURL(await response.blob());
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
