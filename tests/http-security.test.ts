import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appOrigin, JsonInputError, limitedJson, sameOrigin } from '../lib/http-security';
import { ingestionRejection } from '../lib/ingestion-limit';

test('public origin is pinned even behind an internal proxy and HTTP is not equivalent to HTTPS', () => {
  const previous = process.env.APP_PUBLIC_ORIGIN;
  process.env.APP_PUBLIC_ORIGIN = 'https://app.example';
  try {
    const req = (origin: string) => new Request('http://localhost/api/progress', { headers: { origin, host: 'localhost' } });
    assert.equal(appOrigin(req('https://app.example')), 'https://app.example');
    assert.equal(sameOrigin(req('https://app.example')), true);
    assert.equal(sameOrigin(req('http://app.example')), false);
    assert.equal(sameOrigin(req('http://localhost')), false);
  } finally {
    if (previous === undefined) delete process.env.APP_PUBLIC_ORIGIN;
    else process.env.APP_PUBLIC_ORIGIN = previous;
  }
});

test('JSON accepts UTF-8 within budget and limits chunked input by bytes', async () => {
  const request = (body: BodyInit, type = 'application/json; charset=utf-8') => new Request('http://localhost/', {
    method: 'POST', headers: { 'content-type': type }, body, duplex: 'half',
  } as RequestInit);
  const json = '{"name":"日本"}';
  const bytes = new TextEncoder().encode(json);
  const stream = () => new ReadableStream<Uint8Array>({ start(c) {
    c.enqueue(bytes.subarray(0, 10));
    c.enqueue(bytes.subarray(10));
    c.close();
  } });
  assert.deepEqual(await limitedJson(request(stream()), bytes.length), {name:'日本'});
  await assert.rejects(limitedJson(request(stream()), bytes.length-1), e => e instanceof JsonInputError && e.status === 413);
  await assert.rejects(limitedJson(request(json,'text/plain')), e => e instanceof JsonInputError && e.status === 415);
  await assert.rejects(limitedJson(request('{')), e => e instanceof JsonInputError && e.status === 400);
});

test('ingestion is throttled before persistence, with separate route budgets and no forwarding-header fallback', async () => {
  const request = new Request('https://app.example/', {headers:{ 'x-forwarded-for':'192.0.2.8' }});
  const keys:string[] = [];
  const limiter = { async limit({key}:{key:string}) { keys.push(key); return {success:false}; } };
  const rejected = await ingestionRejection(request,limiter,'analytics');
  assert.equal(rejected?.status,429);
  assert.equal(rejected?.headers.get('retry-after'),'60');
  assert.equal((await ingestionRejection(request,limiter,'feedback'))?.status,429);
  assert.deepEqual(keys,['nftlab:analytics:unknown','nftlab:feedback:unknown']);
  assert.equal((await ingestionRejection(request,undefined,'analytics'))?.status,503);
  assert.equal(await ingestionRejection(request,{limit:async()=>({success:true})},'analytics'),undefined);
});
