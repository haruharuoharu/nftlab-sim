import type { AuthorizationCache, SeekerConnectConfig, StoredAuthorization } from '@solana-mobile/seeker-connect-wallet-standard';

export const SEEKER_WALLET_NAME = 'Seeker Connect';
export const seekerConnectConfig = {
  identity: {
    name: 'NFTLab Sim',
    uri: process.env.NEXT_PUBLIC_APP_URL || 'https://nftlab-sim.haruharuoharu.workers.dev/',
    icon: '/logo.svg',
  },
  relayDomain: 'relay.solanamobile.com',
  chain: 'solana:devnet',
} as const satisfies SeekerConnectConfig;

// Android is only a display gate, not proof that a phone is a Seeker.
export function shouldOfferSeekerConnect(enabled: string | undefined, userAgent: string): boolean {
  return enabled === 'true' && /Android/i.test(userAgent);
}

// Never restore another network's authorization. Keep working if browser storage
// is blocked/full, and do not expose authorization tokens to app telemetry.
export function devnetAuthorizationCache(persistent: AuthorizationCache): AuthorizationCache {
  let memory: StoredAuthorization | undefined;
  let usePersistent = true;
  return {
    async get() {
      let cached = memory;
      try { if (usePersistent) cached = await persistent.get() ?? memory; } catch { usePersistent = false; }
      if (cached?.chain === seekerConnectConfig.chain) return cached;
      if (cached) {
        memory = undefined;
        try { if (usePersistent) await persistent.clear(); } catch { usePersistent = false; }
      }
      return undefined;
    },
    async set(authorization) {
      if (authorization.chain !== seekerConnectConfig.chain) throw new Error('Seeker Connect requires Devnet.');
      memory = authorization;
      try { if (usePersistent) await persistent.set(authorization); } catch { usePersistent = false; }
    },
    async clear() {
      memory = undefined;
      try { if (usePersistent) await persistent.clear(); } catch { usePersistent = false; }
    },
  };
}

let registration: Promise<void> | undefined;
export function registerSeekerWallet(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  // One registration across React Strict Mode mounts. No server-side SDK import,
  // wallet launch, relay connection, or automatic authorization here.
  registration ??= (async () => {
    const [{ getWallets }, { registerSeekerConnect, createLocalStorageAuthorizationCache }] = await Promise.all([
      import('@wallet-standard/app'),
      import('@solana-mobile/seeker-connect-wallet-standard'),
    ]);
    if (getWallets().get().some(wallet => wallet.name === SEEKER_WALLET_NAME)) return;
    registerSeekerConnect({
      ...seekerConnectConfig,
      authorizationCache: devnetAuthorizationCache(createLocalStorageAuthorizationCache()),
    });
  })().catch(error => { registration = undefined; throw error; });
  return registration;
}
