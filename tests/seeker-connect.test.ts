import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { StoredAuthorization } from '@solana-mobile/seeker-connect-wallet-standard';
import { devnetAuthorizationCache, shouldOfferSeekerConnect } from '../lib/seeker-connect';

const authorization = (chain: StoredAuthorization['chain']): StoredAuthorization => ({
  chain, authToken: 'test-only', accounts: [],
  capabilities: { supportedTransactionVersions: ['legacy', 0], features: ['solana:signTransactions'], supportsSignAndSendTransactions: true },
});

test('Seeker opt-in offers Android devices only; desktop and iOS keep normal discovery', () => {
  for (const enabled of [undefined, 'false', 'TRUE']) assert.equal(shouldOfferSeekerConnect(enabled, 'Android'), false);
  assert.equal(shouldOfferSeekerConnect('true', 'Mozilla/5.0 (Linux; Android 16; Seeker)'), true);
  assert.equal(shouldOfferSeekerConnect('true', 'Mozilla/5.0 (Linux; Android 16; Pixel 9)'), true); // Not device attestation.
  for (const ua of ['Mozilla/5.0 (Windows NT 10.0)', 'Mozilla/5.0 (X11; Linux x86_64)', 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0)']) {
    assert.equal(shouldOfferSeekerConnect('true', ua), false);
  }
});

test('authorization restores Devnet only and rejects cross-network writes', async () => {
  let saved: StoredAuthorization | undefined = authorization('solana:mainnet');
  const cache = devnetAuthorizationCache({ get: async () => saved, set: async value => { saved = value; }, clear: async () => { saved = undefined; } });
  assert.equal(await cache.get(), undefined);
  assert.equal(saved, undefined);
  await assert.rejects(cache.set(authorization('solana:mainnet')), /requires Devnet/);
  const devnet = authorization('solana:devnet');
  await cache.set(devnet);
  assert.deepEqual(await cache.get(), devnet);
  await cache.clear();
  assert.equal(await cache.get(), undefined);
});

test('blocked/full browser storage permits connection and cannot restore a failed-to-delete token', async () => {
  const stale = authorization('solana:devnet');
  const cache = devnetAuthorizationCache({ get: async () => stale, set: async () => { throw Error('quota'); }, clear: async () => { throw Error('blocked'); } });
  assert.deepEqual(await cache.get(), stale);
  await cache.clear();
  assert.equal(await cache.get(), undefined);
  await cache.set(stale);
  assert.deepEqual(await cache.get(), stale);
  await cache.clear();
  assert.equal(await cache.get(), undefined);
  const blocked = devnetAuthorizationCache({ get: async () => { throw Error('blocked'); }, set: async () => { throw Error('blocked'); }, clear: async () => { throw Error('blocked'); } });
  assert.equal(await blocked.get(), undefined);
  await blocked.set(stale);
  assert.deepEqual(await blocked.get(), stale);
});
