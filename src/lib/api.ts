export async function apiFetch<T>(
  path: string,
  options: RequestInit & { bearerToken?: string | null } = {}
): Promise<T> {
  const { bearerToken, headers, ...rest } = options;
  const reqHeaders = new Headers(headers);
  const isFormData = typeof FormData !== 'undefined' && rest.body instanceof FormData;

  if (!isFormData && !reqHeaders.has('Content-Type') && rest.body) {
    reqHeaders.set('Content-Type', 'application/json');
  }
  if (!reqHeaders.has('X-Requested-With')) {
    reqHeaders.set('X-Requested-With', 'fetch');
  }
  if (bearerToken) {
    reqHeaders.set('Authorization', `Bearer ${bearerToken}`);
  }

  const res = await fetch(path, {
    ...rest,
    headers: reqHeaders,
    credentials: 'include',
  });

  const contentType = res.headers.get('content-type') || '';
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    if (contentType.includes('application/json')) {
      const errData = (await res.json()) as { error?: string };
      if (errData?.error) message = errData.error;
    } else {
      const txt = await res.text();
      if (txt) message = txt;
    }
    const err = new Error(message) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }

  if (contentType.includes('application/json')) {
    return (await res.json()) as T;
  }
  return (await res.text()) as unknown as T;
}
