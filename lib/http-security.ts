// Do not trust forwarded host/protocol headers for a publicly configured app.
export function appOrigin(request: Request): string | null {
  const configured = process.env.APP_PUBLIC_ORIGIN || process.env.NEXT_PUBLIC_APP_URL;
  try {
    let url = configured ? new URL(configured) : new URL(request.url);
    const loopback = ['localhost', '127.0.0.1', '[::1]'];
    if (configured) {
      if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
    } else {
      // Next may report its wildcard listen address or normalize loopback IPs.
      // Use Host only for local previews and only if it is itself loopback.
      const host = request.headers.get('host');
      if (host && [...loopback, '0.0.0.0', '[::]'].includes(url.hostname)) {
        if (!/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/.test(host)) return null;
        url = new URL(url.protocol + '//' + host);
      }
      if (!loopback.includes(url.hostname)) return null;
    }
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback.includes(url.hostname))) return null;
    return url.origin;
  } catch { return null; }
}

export function sameOrigin(request: Request): boolean {
  // Browsers attach Fetch Metadata that page scripts cannot override.
  const site = request.headers.get('sec-fetch-site');
  if (site !== null && site !== 'same-origin') return false;
  const origin = appOrigin(request);
  return origin !== null && request.headers.get('origin') === origin;
}

export class JsonInputError extends Error {
  constructor(readonly status: 400 | 413 | 415) { super('Invalid JSON request'); }
}

export async function limitedJson(request: Request, max = 1024): Promise<unknown> {
  const mediaType = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
  if (mediaType !== 'application/json') throw new JsonInputError(415);
  if (Number(request.headers.get('content-length')) > max) throw new JsonInputError(413);
  const reader = request.body?.getReader();
  if (!reader) throw new JsonInputError(400);
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0;
  let json = '';
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      bytes += part.value.byteLength;
      if (bytes > max) throw new JsonInputError(413);
      json += decoder.decode(part.value, { stream: true });
    }
    return JSON.parse(json + decoder.decode()) as unknown;
  } catch (error) {
    // Do not wait for a canceled branch of a tee'd body to drain.
    void reader.cancel().catch(() => {});
    throw error instanceof JsonInputError ? error : new JsonInputError(400);
  } finally { reader.releaseLock(); }
}
