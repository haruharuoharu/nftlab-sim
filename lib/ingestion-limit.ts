import { isIP } from 'node:net';

export interface IngestionLimiter {
  limit(input: { key: string }): Promise<{ success: boolean }>;
}

export const INGESTION_PERIOD = 60;

export async function ingestionRejection(
  request: Request, limiter: IngestionLimiter | undefined, route: 'analytics' | 'feedback',
): Promise<Response | undefined> {
  const unavailable = () => Response.json({error:'Submission unavailable'},{status:503,headers:{'Cache-Control':'no-store'}});
  if (!limiter) return unavailable();
  // Use only the provider's edge header. Keep the IP out of D1, responses and logs.
  // Requests without the header share a bounded allowance for this endpoint.
  const ip = request.headers.get('cf-connecting-ip') || '';
  try {
    if ((await limiter.limit({key:`nftlab:${route}:${isIP(ip) ? ip : 'unknown'}`})).success) return;
    return Response.json({error:'Too many submissions'},{status:429,headers:{
      'Cache-Control':'no-store', 'Retry-After':String(INGESTION_PERIOD),
    }});
  } catch { return unavailable(); }
}
