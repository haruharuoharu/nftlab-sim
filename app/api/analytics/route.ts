import { analyticsSchema } from '@/lib/analytics';
import { analyticsEnvironment, NO_STORE, publicRefs, registeredRef } from '@/lib/analytics-server';
import { JsonInputError, limitedJson, sameOrigin } from '@/lib/http-security';
import { ingestionRejection } from '@/lib/ingestion-limit';
export const dynamic = 'force-dynamic';
export async function GET() {
  const db=analyticsEnvironment().ANALYTICS_DB;
  if(!db)return Response.json({enabled:false},{headers:NO_STORE});
  try{return Response.json({enabled:true,referrals:await publicRefs(db)},{headers:NO_STORE});}catch{return Response.json({enabled:false},{headers:NO_STORE});}
}
export async function POST(request: Request) {
  const response = (body: unknown, status: number) => Response.json(body, {status, headers: NO_STORE});
  if (!sameOrigin(request)) return response({error:'Invalid origin'},403);
  try {
    const parsed = analyticsSchema.safeParse(await limitedJson(request));
    if (!parsed.success) return response({error:'Invalid event'},400);
    const { ANALYTICS_DB: db, INGESTION_LIMITER } = analyticsEnvironment();
    if (!db) return response({enabled:false},503);
    const rejection = await ingestionRejection(request, INGESTION_LIMITER, 'analytics');
    if (rejection) return rejection;
    const p = parsed.data;
    const ref = await registeredRef(db,p.ref);
    const hash = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(p.id));
    const id = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,'0')).join('');
    // First campaign and cohort day are immutable; retries merge milestones atomically.
    await db.prepare(`INSERT INTO analytics_journeys(id,mode,ref,mask,started_day) VALUES(?,?,?,?,date('now'))
      ON CONFLICT(id) DO UPDATE SET mask = analytics_journeys.mask | excluded.mask
      WHERE analytics_journeys.mode = excluded.mode AND analytics_journeys.ref = excluded.ref`)
      .bind(id,p.mode,ref,p.mask).run();
    return response({accepted:true},200);
  } catch (error) {
    if (error instanceof JsonInputError) return response({error:'Invalid event'},error.status);
    return response({error:'Measurement unavailable'},503);
  }
}
