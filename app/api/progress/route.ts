import { cookies } from 'next/headers';
import { type NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { db } from '@/lib/db';
import { JsonInputError, limitedJson, sameOrigin } from '@/lib/http-security';
import { progressSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const json = (body: unknown, status = 200) => NextResponse.json(body, {
  status, headers: { 'Cache-Control': 'no-store', Vary: 'Cookie' },
});

async function session() {
  const jar = await cookies();
  const id = jar.get('nftlab-session')?.value;
  if (id && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)) return id;
  const next = randomUUID();
  jar.set('nftlab-session', next, {
    httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 60 * 60 * 24 * 90,
  });
  return next;
}

function namespace(req: NextRequest) {
  const n = req.nextUrl.searchParams.get('namespace') ?? 'demo';
  return n === 'demo' || n === 'devnet' ? n : null;
}

export async function GET(req: NextRequest) {
  const ns = namespace(req);
  if (!ns) return json({error:'Invalid namespace'},400);
  try {
    const pool = db();
    if (!pool) return json({storage:'browser',progress:null});
    const result = await pool.query('SELECT progress FROM learning_progress WHERE session_id=$1 AND namespace=$2', [await session(), ns]);
    return json({storage:'postgres',progress:result.rows[0]?.progress??null});
  } catch {
    return json({error:'保存先に接続できません。ブラウザの進捗は保持されています。'},503);
  }
}

export async function PUT(req: NextRequest) {
  if (!sameOrigin(req)) return json({error:'Invalid origin'},403);
  const ns = namespace(req);
  if (!ns) return json({error:'Invalid namespace'},400);
  try {
    const progress = progressSchema.safeParse(await limitedJson(req, 16384));
    if (!progress.success) return json({error:'Invalid progress'},400);
    const pool = db();
    if (!pool) return json({storage:'browser'});
    await pool.query('INSERT INTO learning_progress(session_id,namespace,progress) VALUES($1,$2,$3) ON CONFLICT(session_id,namespace) DO UPDATE SET progress=$3,updated_at=now()', [await session(),ns,JSON.stringify(progress.data)]);
    return json({storage:'postgres'});
  } catch (error) {
    if (error instanceof JsonInputError) return json({error:'Invalid progress'},error.status);
    return json({error:'保存先に接続できません。'},503);
  }
}
