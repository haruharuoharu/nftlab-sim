import { getCloudflareContext } from '@opennextjs/cloudflare';
import type { IngestionLimiter } from './ingestion-limit';
// Minimal binding interface avoids adding a global Workers type dependency to Next.js.
export interface AnalyticsDatabase {
  prepare(sql: string): {bind(...values: unknown[]): {run(): Promise<unknown>; all(): Promise<{results: Record<string, unknown>[]}>}};
}
interface AnalyticsEnvironment {
  ANALYTICS_DB?: AnalyticsDatabase;
  ANALYTICS_REPORT_TOKEN?: string;
  INGESTION_LIMITER?: IngestionLimiter;
}
export function analyticsEnvironment(): AnalyticsEnvironment {
  try { return getCloudflareContext().env as unknown as AnalyticsEnvironment; }
  catch { return {}; }
}
export const NO_STORE = {'Cache-Control': 'no-store', 'Vary': 'Authorization'};

export async function registeredRef(db:AnalyticsDatabase, value:string){
 if(value==='direct')return 'direct';
 const {results}=await db.prepare('SELECT code FROM communities WHERE code = ?').bind(value).all();
 return results.length?value:'direct';
}
export async function publicRefs(db:AnalyticsDatabase){
 const {results}=await db.prepare('SELECT code FROM communities ORDER BY code').bind().all();
 return ['direct',...results.map(r=>String(r.code))];
}
